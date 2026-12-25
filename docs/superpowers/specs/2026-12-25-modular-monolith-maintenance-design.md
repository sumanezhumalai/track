# Modular Monolith, Schema Segregation & Maintenance Toggle Design

**Date:** 2026-12-25  
**Branch:** `SupportV4`  
**Scope:** Backend refactor + database migration (`V6__modular_schemas_and_maintenance.sql`).  
**Explicitly Out of Scope:** Ticketing feature (`instructions.md` is untouched; when implemented later, its migration becomes `V7__*.sql` using the new schemas) and all React frontend files.

---

## 1. Goals & Guarantees

1. **Modular, isolated backend:** Reorganize `com.something.support` from flat technical layers into domain-owned modules matching PostgreSQL schemas 1:1.
2. **Database schema segregation with zero data loss:** Move existing tables and `module_status` ENUM from `"EGS"` into domain schemas (`identity`, `sessions`, `kanban`, `core`) using PostgreSQL metadata-only `SET SCHEMA` statements inside a single transaction. Preserve all rows, primary keys, sequences, indexes, unique constraints, and foreign keys.
3. **Per-service maintenance mode:** Allow `ADMIN` users to put any individual domain (`users`, `sessions`, `kanban`, `analytics`) into maintenance live without restarting the app, returning HTTP `503 Service Unavailable` for that domain while all other routes continue operating normally.
4. **Full API compatibility:** Zero changes to existing REST paths, payloads, HTTP methods, status codes, or security roles (only adding the two maintenance endpoints).
5. **No new dependencies:** Zero changes to `pom.xml`.
6. **Future-ready for Strangler Fig:** Clean module boundaries + schema ownership allow any module to be extracted later into its own deployable service with minimal rework.

---

## 2. Database Migration (`V6__modular_schemas_and_maintenance.sql`)

**File:** `src/main/resources/db/migration/V6__modular_schemas_and_maintenance.sql`  
*(Executed manually via `psql` — this repository has no Flyway dependency and runs with `spring.jpa.hibernate.ddl-auto=validate`.)*

### 2.1 Schema Mapping

Lowercase, non-reserved PostgreSQL schema names are used (`user` is a reserved keyword in PostgreSQL and is intentionally avoided). Existing table names are **not** renamed.

| Current Location | Target Schema | Objects Moved |
| :--- | :--- | :--- |
| `"EGS"` | `identity` | `"devSupport"`, `"generalSupport"` |
| `"EGS"` | `sessions` | `team_sessions` |
| `"EGS"` | `kanban` | `module_status` *(ENUM)*, `project`, `project_version`, `project_member`, `module`, `module_assignee`, `module_subtask` |
| `"EGS"` | `core` | `"Audits"` |
| *(new table)* | `core` | `service_maintenance` |

The empty `"EGS"` schema is intentionally **not** dropped so rollback stays simple and safe.

### 2.2 Idempotency & SQL Specification

Because `ALTER TABLE ... SET SCHEMA` fails if the object has already moved, each move is guarded with a `DO $$ ... END $$;` check against `pg_tables` / `pg_type` + `pg_namespace`, making `V6` safe to re-run.

```sql
BEGIN;

-- 1. Create domain schemas
CREATE SCHEMA IF NOT EXISTS identity;
CREATE SCHEMA IF NOT EXISTS sessions;
CREATE SCHEMA IF NOT EXISTS kanban;
CREATE SCHEMA IF NOT EXISTS core;

-- 2. Move existing objects (metadata-only; zero row copy or loss)
DO $$
DECLARE
    tbl TEXT;
BEGIN
    -- identity
    FOREACH tbl IN ARRAY ARRAY['devSupport', 'generalSupport'] LOOP
        IF EXISTS (SELECT 1 FROM pg_tables WHERE schemaname = 'EGS' AND tablename = tbl) THEN
            EXECUTE format('ALTER TABLE "EGS".%I SET SCHEMA identity', tbl);
        END IF;
    END LOOP;

    -- sessions
    IF EXISTS (SELECT 1 FROM pg_tables WHERE schemaname = 'EGS' AND tablename = 'team_sessions') THEN
        EXECUTE 'ALTER TABLE "EGS".team_sessions SET SCHEMA sessions';
    END IF;

    -- kanban ENUM (must remain attached to module.status automatically)
    IF EXISTS (
        SELECT 1 FROM pg_type t
        JOIN pg_namespace n ON n.oid = t.typnamespace
        WHERE n.nspname = 'EGS' AND t.typname = 'module_status'
    ) THEN
        EXECUTE 'ALTER TYPE "EGS".module_status SET SCHEMA kanban';
    END IF;

    -- kanban tables
    FOREACH tbl IN ARRAY ARRAY[
        'project', 'project_version', 'project_member',
        'module', 'module_assignee', 'module_subtask'
    ] LOOP
        IF EXISTS (SELECT 1 FROM pg_tables WHERE schemaname = 'EGS' AND tablename = tbl) THEN
            EXECUTE format('ALTER TABLE "EGS".%I SET SCHEMA kanban', tbl);
        END IF;
    END LOOP;

    -- core
    IF EXISTS (SELECT 1 FROM pg_tables WHERE schemaname = 'EGS' AND tablename = 'Audits') THEN
        EXECUTE 'ALTER TABLE "EGS"."Audits" SET SCHEMA core';
    END IF;
END $$;

-- 3. New table for live per-service maintenance toggles
CREATE TABLE IF NOT EXISTS core.service_maintenance (
    service_key VARCHAR(50)  PRIMARY KEY,
    enabled     BOOLEAN      NOT NULL DEFAULT FALSE,
    message     VARCHAR(255),
    updated_by  VARCHAR(100),
    updated_at  TIMESTAMP    NOT NULL DEFAULT NOW()
);

INSERT INTO core.service_maintenance (service_key, enabled, message, updated_by)
VALUES
    ('users',     FALSE, 'User Management is temporarily under maintenance.',     'system'),
    ('sessions',  FALSE, 'Support Sessions is temporarily under maintenance.',    'system'),
    ('kanban',    FALSE, 'Features & Modules is temporarily under maintenance.',  'system'),
    ('analytics', FALSE, 'Analytics is temporarily under maintenance.',           'system')
ON CONFLICT (service_key) DO NOTHING;

COMMIT;
```

### 2.3 Symmetric Rollback Script

Documented as a separate commented rollback block (or companion manual command) — never executed automatically:

```sql
BEGIN;

DO $$
DECLARE
    tbl TEXT;
BEGIN
    FOREACH tbl IN ARRAY ARRAY['devSupport', 'generalSupport'] LOOP
        IF EXISTS (SELECT 1 FROM pg_tables WHERE schemaname = 'identity' AND tablename = tbl) THEN
            EXECUTE format('ALTER TABLE identity.%I SET SCHEMA "EGS"', tbl);
        END IF;
    END LOOP;

    IF EXISTS (SELECT 1 FROM pg_tables WHERE schemaname = 'sessions' AND tablename = 'team_sessions') THEN
        EXECUTE 'ALTER TABLE sessions.team_sessions SET SCHEMA "EGS"';
    END IF;

    IF EXISTS (
        SELECT 1 FROM pg_type t
        JOIN pg_namespace n ON n.oid = t.typnamespace
        WHERE n.nspname = 'kanban' AND t.typname = 'module_status'
    ) THEN
        EXECUTE 'ALTER TYPE kanban.module_status SET SCHEMA "EGS"';
    END IF;

    FOREACH tbl IN ARRAY ARRAY[
        'project', 'project_version', 'project_member',
        'module', 'module_assignee', 'module_subtask'
    ] LOOP
        IF EXISTS (SELECT 1 FROM pg_tables WHERE schemaname = 'kanban' AND tablename = tbl) THEN
            EXECUTE format('ALTER TABLE kanban.%I SET SCHEMA "EGS"', tbl);
        END IF;
    END LOOP;

    IF EXISTS (SELECT 1 FROM pg_tables WHERE schemaname = 'core' AND tablename = 'Audits') THEN
        EXECUTE 'ALTER TABLE core."Audits" SET SCHEMA "EGS"';
    END IF;
END $$;

DROP TABLE IF EXISTS core.service_maintenance;

COMMIT;
```

---

## 3. Modular Package Structure

`EgssupportApplication` remains at `com.something.support` so component scanning automatically discovers every domain module. All domain classes move into packages aligned 1:1 with their PostgreSQL schema:

```text
src/main/java/com/something/support/
├── EgssupportApplication.java
├── core/
│   ├── config/
│   │   ├── PasswordConfig.java
│   │   ├── SecurityConfig.java
│   │   └── WebMvcConfig.java
│   ├── audit/
│   │   ├── Audit.java                     (@Table(name = "\"Audits\"", schema = "core"))
│   │   ├── AuditRepository.java
│   │   └── AuditService.java
│   └── maintenance/
│       ├── ServiceMaintenance.java        (@Table(name = "service_maintenance", schema = "core"))
│       ├── ServiceMaintenanceRepository.java
│       ├── MaintenanceService.java
│       ├── MaintenanceInterceptor.java
│       ├── MaintenanceController.java
│       └── dto/
│           ├── MaintenanceStatusResponse.java
│           └── MaintenanceUpdateRequest.java
├── identity/
│   ├── controller/
│   │   ├── AuthController.java            (/api/auth)
│   │   └── UserController.java            (/api/users)
│   ├── service/
│   │   └── UserService.java
│   ├── repository/
│   │   ├── DevSupportRepository.java
│   │   └── GeneralSupportRepository.java
│   ├── entity/
│   │   ├── DevSupport.java                (@Table(name = "\"devSupport\"", schema = "identity"))
│   │   └── GeneralSupport.java            (@Table(name = "\"generalSupport\"", schema = "identity"))
│   └── dto/
│       ├── ChangePasswordRequest.java
│       ├── LoginRequest.java
│       └── UserRequest.java
├── sessions/
│   ├── controller/
│   │   └── SessionController.java         (/api/sessions)
│   ├── service/
│   │   └── SessionService.java
│   ├── repository/
│   │   └── TeamSessionRepository.java
│   ├── entity/
│   │   └── TeamSession.java               (@Table(name = "team_sessions", schema = "sessions"))
│   └── dto/
│       └── SessionRequest.java
├── kanban/
│   ├── controller/
│   │   ├── KanbanDashboardController.java (/api/kanban/dashboard)
│   │   ├── ModuleController.java          (/api/kanban/modules)
│   │   └── ProjectController.java         (/api/kanban/projects)
│   ├── service/
│   │   ├── ModuleAnalyticsService.java
│   │   ├── ModuleService.java
│   │   └── ProjectService.java
│   ├── repository/
│   │   ├── ModuleAssigneeRepository.java
│   │   ├── ModuleRepository.java
│   │   ├── ModuleSubtaskRepository.java
│   │   ├── ProjectMemberRepository.java
│   │   ├── ProjectRepository.java
│   │   └── ProjectVersionRepository.java
│   ├── entity/
│   │   ├── Module.java                    (@Table(name = "module", schema = "kanban"), columnDefinition = "kanban.module_status")
│   │   ├── ModuleAssignee.java            (@Table(name = "module_assignee", schema = "kanban"))
│   │   ├── ModuleSubtask.java             (@Table(name = "module_subtask", schema = "kanban"))
│   │   ├── Project.java                   (@Table(name = "project", schema = "kanban"))
│   │   ├── ProjectMember.java             (@Table(name = "project_member", schema = "kanban"))
│   │   └── ProjectVersion.java            (@Table(name = "project_version", schema = "kanban"))
│   ├── enums/
│   │   └── ModuleStatus.java
│   └── dto/
│       ├── DashboardStatsResponse.java
│       ├── KanbanBoardResponse.java
│       ├── ModuleAnalyticsResponse.java
│       ├── ModuleReorderRequest.java
│       ├── ModuleRequest.java
│       ├── ProjectMemberRequest.java
│       ├── ProjectRequest.java
│       └── ProjectVersionRequest.java
└── analytics/
    └── controller/
        └── AnalyticsController.java       (/api/analytics)
```

### Module Boundary Rules
- **Repository ownership:** No module may import another module's `repository` package.
- **Entity ownership:** Only the owning module may write to its entities.
- **Cross-module composition:** `analytics` is a read-only facade that calls `SessionService` and `ModuleAnalyticsService` directly.
- **Shared infrastructure:** Security, audit logging, and maintenance controls live exclusively in `core`.

*(Note on `hibernate.globally_quoted_identifiers=true`: existing `@Table` annotations already match Hibernate's quoting behavior; `Module.status` uses `columnDefinition = "kanban.module_status"` because `kanban` is lowercase and unquoted.)*

---

## 4. Per-Service Maintenance Toggle

### 4.1 Route-to-Service Mapping

`MaintenanceInterceptor` is registered in `WebMvcConfig.addInterceptors(...)` on `/api/**`. Because Spring MVC interceptors run **after** Spring Security filters, unauthenticated requests still receive `401` and unauthorized admin requests still receive `403`.

Path matching strips `request.getContextPath()` (`/egssupport`) before matching so it works consistently with and without the servlet context path (including in MockMvc tests):

| Path Prefix | Service Key | Can Be Blocked? |
| :--- | :--- | :--- |
| `/api/users/**` | `users` | Yes *(includes `GET /api/users/ae`)* |
| `/api/sessions/**` | `sessions` | Yes |
| `/api/kanban/**` | `kanban` | Yes |
| `/api/analytics/**` | `analytics` | Yes |
| `/api/auth/**` | *(exempt)* | **Never** (users/admins must always be able to log in/out) |
| `/api/maintenance/**` | *(exempt)* | **Never** (status check always readable) |
| `/api/admin/maintenance/**` | *(exempt)* | **Never** (admins can never lock themselves out) |

### 4.2 Maintenance HTTP Response

When a mapped service key has `enabled = true`, `MaintenanceInterceptor.preHandle(...)` short-circuits with HTTP `503 Service Unavailable`, `Content-Type: application/json`:

```json
{
  "service": "kanban",
  "maintenance": true,
  "message": "Features & Modules is temporarily under maintenance."
}
```

If `message` is null or blank in the database, a clean default message (`"<serviceKey> service is temporarily under maintenance."`) is returned.

### 4.3 Caching Strategy (`MaintenanceService`)

- Holds a `volatile` snapshot (`Map<String, ServiceMaintenance>`) with a **5-second TTL**.
- On read (`getStatus(serviceKey)` / `getAllStatuses()`), if the snapshot is null or older than 5 seconds, reloads all rows (`findAll()`, 4 rows) from `core.service_maintenance` in a single query.
- On write (`updateStatus(serviceKey, request, adminUsername)`):
  1. Validates `serviceKey` exists (throws `ResponseStatusException(HttpStatus.NOT_FOUND, ...)` if unknown).
  2. Updates `enabled`, `message` (trimmed; preserves existing default if omitted/null), `updatedBy`, `updatedAt`.
  3. Saves to DB and **immediately refreshes** the in-memory snapshot (zero stale window for API toggles).
  4. Logs via `AuditService.log("MAINTENANCE_UPDATED: " + serviceKey + " enabled=" + enabled, adminUsername, "SUCCESS")`.

### 4.4 REST API Endpoints (`MaintenanceController`)

| Method | Endpoint | Auth | Request / Response |
| :--- | :--- | :--- | :--- |
| `GET` | `/api/maintenance` | Authenticated | `200 OK` → `List<MaintenanceStatusResponse>` (`serviceKey`, `enabled`, `message`, `updatedBy`, `updatedAt`) |
| `PUT` | `/api/admin/maintenance/{serviceKey}` | `ROLE_ADMIN` | Body `{ "enabled": boolean, "message": string? }` → `200 OK` `MaintenanceStatusResponse`, or `404` unknown key, `400` missing `enabled`, `401`/`403` auth errors |

### 4.5 SecurityConfig Additions

Inserted before `.requestMatchers("/api/**").authenticated()`:

```java
.requestMatchers(HttpMethod.GET, "/api/maintenance").authenticated()
.requestMatchers("/api/admin/maintenance/**").hasRole("ADMIN")
```

---

## 5. Testing Strategy

1. **Update all 9 existing test files** in `src/test/java/com/something/support/` for moved package imports (zero behavioral changes to existing assertions).
2. **Add `MaintenanceServiceTest` (unit):**
   - Returns cached snapshot within TTL without re-querying repository.
   - Refreshes after TTL expires.
   - `updateStatus` persists changes, immediately updates cache, logs audit entry.
   - Rejects unknown `serviceKey` with `404`.
3. **Add `MaintenanceInterceptorTest` (unit / MockMvc):**
   - Maps `/api/users/**`, `/api/sessions/**`, `/api/kanban/**`, `/api/analytics/**` accurately (with and without `/egssupport` context path).
   - Never blocks `/api/auth/**`, `/api/maintenance`, `/api/admin/maintenance/**`.
   - When `kanban` is enabled, `/api/kanban/projects` returns `503` JSON while `/api/sessions` and `/api/users/ae` pass through cleanly.
4. **Add `MaintenanceControllerTest` (MockMvc):**
   - Unauthenticated `GET /api/maintenance` returns `401`.
   - Authenticated `DEV` can `GET /api/maintenance` (`200`) and gets `403` on `PUT /api/admin/maintenance/kanban`.
   - Authenticated `ADMIN` can `PUT /api/admin/maintenance/kanban` (`200`) and immediately gets `503` on `/api/kanban/**`, then restore `enabled = false` and get normal access back.
   - Unknown service key returns `404`.
   - Missing `enabled` field returns `400`.

---

## 6. Safe Cutover & Verification Checklist

1. **Pre-migration check:** Confirm backup exists (e.g., `/home/suman/Downloads/egs_support_backup_2026-12-25.sql` or fresh `pg_dump`) and record row counts for all 10 existing tables in `"EGS"`.
2. **Run migration:** Execute `V6__modular_schemas_and_maintenance.sql` via `psql` against `egs_support`.
3. **Verify idempotency & data integrity:** Re-run `V6` cleanly (no errors); compare row counts across `identity`, `sessions`, `kanban`, and `core` against the pre-migration snapshot (must match 100% identically).
4. **Verify build & tests:** Run `mvn test` — all existing tests + new maintenance tests must pass.
5. **Verify startup validation:** Boot the Spring Boot app with `spring.jpa.hibernate.ddl-auto=validate` and confirm clean startup against the segregated schemas.
6. **Verify live maintenance toggle:** Toggle `kanban` ON → confirm `/api/kanban/**` returns `503` while `/api/auth/me`, `/api/sessions`, and `/api/users/ae` keep working → toggle `kanban` OFF → confirm `/api/kanban/**` returns `200` and `"Audits"` contains the maintenance toggle entries.
7. **Rollback note:** If rollback is ever required, deploy the previous JAR immediately alongside running the symmetric rollback SQL from Section 2.3.
