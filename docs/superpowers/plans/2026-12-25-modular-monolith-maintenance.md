# Modular Monolith, Schema Segregation & Maintenance Toggle Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Refactor the existing backend into a schema-aligned modular monolith (`core`, `identity`, `sessions`, `kanban`, `analytics`), segregate existing PostgreSQL objects from `"EGS"` into domain schemas via an atomic idempotent `V6` migration, and add live per-service maintenance toggles backed by `core.service_maintenance`.

**Architecture:** Package-by-feature reorganization matching PostgreSQL schemas 1:1 with zero API URL changes, zero data loss (`SET SCHEMA` metadata-only moves), and zero new Maven dependencies. Maintenance enforcement uses a Spring MVC `HandlerInterceptor` registered on `/api/**` (running after Spring Security so `401`/`403` take precedence) backed by `MaintenanceService` with a 5-second TTL in-memory snapshot invalidated immediately on admin updates.

**Tech Stack:** Java 17, Spring Boot 4.1.1, Spring Data JPA/Hibernate (`ddl-auto=validate`, `globally_quoted_identifiers=true`), Spring Security, Jackson 3 (`tools.jackson.databind.ObjectMapper`), PostgreSQL, JUnit 5, Mockito, Maven.

**Spec:** [2026-12-25-modular-monolith-maintenance-design.md](file:///home/suman/Projects/egssupport/docs/superpowers/specs/2026-12-25-modular-monolith-maintenance-design.md)

## Global Constraints

- **Zero modification or loss** of existing PostgreSQL records, primary keys, sequences, indexes, unique constraints, or foreign keys.
- Existing table names are **not** renamed (`"devSupport"`, `"generalSupport"`, `team_sessions`, `"Audits"`, `project`, `project_version`, `project_member`, `module`, `module_assignee`, `module_subtask`).
- Empty `"EGS"` schema is **kept intact** (not dropped) for clean rollback.
- All DB changes live in `src/main/resources/db/migration/V6__modular_schemas_and_maintenance.sql` (manual `psql` execution; no Flyway).
- **Zero changes** to `pom.xml`, `instructions.md`, ticketing feature, or React frontend files (`frontend/`).
- **Zero changes** to existing REST endpoint paths, request/response payloads, or authorization roles.
- Use **Jackson 3** (`tools.jackson.databind.ObjectMapper`) — matching existing Spring Boot 4.1.1 tests.

## Review Focus

1. **Quoted/special characters in maintenance `message`** (e.g., quotes, backslashes, newlines): `MaintenanceInterceptor` must serialize JSON with `ObjectMapper` so responses are always valid JSON. *(Test in Task 4)*
2. **Servlet context path `/egssupport` and trailing/nested paths** (e.g., `/egssupport/api/kanban/projects/1/board` vs `/api/kanban`): path matching must strip `request.getContextPath()` and match both exact prefix (`/api/users`) and sub-paths (`/api/users/ae`, `/api/kanban/...`) without misclassifying `/api/users-extra`. *(Test in Task 4)*
3. **Null or blank `message` in DB or `PUT` body**: interceptor and service must fall back cleanly to `"<serviceKey> service is temporarily under maintenance."` when blank/null instead of returning `"null"` or empty message. *(Tests in Task 3 & Task 4)*
4. **Unauthenticated or non-admin requests when a service is in maintenance**: Spring Security runs *before* `MaintenanceInterceptor`, so anonymous requests to a maintenance-enabled route still return `401` (not `503`), and `DEV` users hitting `PUT /api/admin/maintenance/kanban` still get `403`. *(Test in Task 5)*
5. **Direct SQL toggle outside the Admin API**: toggling `core.service_maintenance.enabled` directly in SQL must take effect after the 5-second TTL expires, and `PUT /api/admin/maintenance/{key}` must take effect immediately without waiting for TTL. *(Test in Task 3)*

---

## Task Overview

| Task | Deliverable | Key Output |
| :--- | :--- | :--- |
| 1 | `V6__modular_schemas_and_maintenance.sql` + rollback companion | Atomic idempotent schema segregation (`identity`, `sessions`, `kanban`, `core`) + `core.service_maintenance` |
| 2 | Modular package refactor + `@Table(schema = ...)` updates | 50 existing Java files moved cleanly to `core`, `identity`, `sessions`, `kanban`, `analytics`; all 9 existing tests updated and passing |
| 3 | `core.maintenance` entity, repository, DTOs, and `MaintenanceService` | 5s TTL cached service with instant invalidation, validation, and `AuditService` logging + unit tests |
| 4 | `MaintenanceInterceptor` + `WebMvcConfig` registration | Route-to-service-key mapping, context-path handling, `503` JSON response + unit tests |
| 5 | `MaintenanceController` + `SecurityConfig` rules + integration tests | `GET /api/maintenance` & `PUT /api/admin/maintenance/{serviceKey}` + end-to-end HTTP tests |
| 6 | Full migration, validation & live smoke verification | Row count parity check, idempotency check, full `mvn test`, startup `ddl-auto=validate`, live toggle test |

---

### Task 1: Add `V6__modular_schemas_and_maintenance.sql` Migration

**Files:**
- Create: `src/main/resources/db/migration/V6__modular_schemas_and_maintenance.sql`

**Interfaces:**
- Produces PostgreSQL schemas: `identity`, `sessions`, `kanban`, `core` (leaving empty `"EGS"` intact).
- Produces table: `core.service_maintenance (service_key VARCHAR(50) PRIMARY KEY, enabled BOOLEAN NOT NULL DEFAULT FALSE, message VARCHAR(255), updated_by VARCHAR(100), updated_at TIMESTAMP NOT NULL DEFAULT NOW())` seeded with `'users'`, `'sessions'`, `'kanban'`, `'analytics'`.
- Moves existing ENUM `module_status` to `kanban` and all 10 existing tables per spec Section 2.1.

- [ ] **Step 1: Verify database backup and capture pre-migration row counts**

Run: `psql -U postgres -d egs_support -c "SELECT table_schema, table_name FROM information_schema.tables WHERE table_schema = 'EGS' ORDER BY table_name;"` (confirm exact 10 tables in `"EGS"` and record row counts for all 10 tables before editing/running anything). Confirm `/home/suman/Downloads/egs_support_backup_2026-12-25.sql` exists and is non-empty (or create a fresh `pg_dump` backup first).

- [ ] **Step 2: Write `src/main/resources/db/migration/V6__modular_schemas_and_maintenance.sql`**

Copy the exact idempotent `BEGIN; ... COMMIT;` SQL from Spec Section 2.2 (creating `identity`, `sessions`, `kanban`, `core`, guarded `SET SCHEMA` moves for all 10 tables + `module_status` ENUM, creating `core.service_maintenance`, seeding all 4 rows with `ON CONFLICT (service_key) DO NOTHING`). Include the symmetric rollback SQL from Spec Section 2.3 as a clearly marked commented block at the bottom of the file so rollback stays versioned alongside `V6`.

- [ ] **Step 3: Review SQL syntax & safety**

Verify no `DROP TABLE`, `DROP SCHEMA`, `TRUNCATE`, `DELETE`, or `UPDATE` appears in the active migration body — only `CREATE SCHEMA IF NOT EXISTS`, guarded `ALTER TABLE/TYPE ... SET SCHEMA`, `CREATE TABLE IF NOT EXISTS`, and `INSERT ... ON CONFLICT DO NOTHING`.

- [ ] **Step 4: Commit**

```bash
git add src/main/resources/db/migration/V6__modular_schemas_and_maintenance.sql
git commit -m "db: add V6 migration for modular schemas and service_maintenance"
```

---

### Task 2: Refactor Backend Into Schema-Aligned Modular Monolith

**Files:**
- Move all 49 existing classes (keeping `EgssupportApplication.java` at root `com.something.support`) into the exact package tree in Spec Section 3:
  - `com.something.support.core.config`: `PasswordConfig`, `SecurityConfig`, `WebMvcConfig`
  - `com.something.support.core.audit`: `Audit`, `AuditRepository`, `AuditService`
  - `com.something.support.identity.{controller,service,repository,entity,dto}`: `AuthController`, `UserController`, `UserService`, `DevSupportRepository`, `GeneralSupportRepository`, `DevSupport`, `GeneralSupport`, `ChangePasswordRequest`, `LoginRequest`, `UserRequest`
  - `com.something.support.sessions.{controller,service,repository,entity,dto}`: `SessionController`, `SessionService`, `TeamSessionRepository`, `TeamSession`, `SessionRequest`
  - `com.something.support.kanban.{controller,service,repository,entity,enums,dto}`: `KanbanDashboardController`, `ModuleController`, `ProjectController`, `ModuleAnalyticsService`, `ModuleService`, `ProjectService`, 6 repos, 6 entities, `ModuleStatus`, 8 DTOs
  - `com.something.support.analytics.controller`: `AnalyticsController`
- Update `@Table(schema = ...)` on all 10 existing entities:
  - `Audit.java`: `@Table(name = "\"Audits\"", schema = "core")`
  - `DevSupport.java`: `@Table(name = "\"devSupport\"", schema = "identity")`
  - `GeneralSupport.java`: `@Table(name = "\"generalSupport\"", schema = "identity")`
  - `TeamSession.java`: `@Table(name = "team_sessions", schema = "sessions")`
  - `Module.java`: `@Table(name = "module", schema = "kanban")` and `@Column(columnDefinition = "kanban.module_status", nullable = false)`
  - `ModuleAssignee.java`, `ModuleSubtask.java`, `Project.java`, `ProjectMember.java`, `ProjectVersion.java`: `schema = "kanban"`
- Update Javadoc/comments referencing `"EGS".module_status` in `Module.java` and `ModuleStatus.java` to `kanban.module_status`.
- Update imports (and inline fully-qualified refs such as `com.something.support.dto.KanbanBoardResponse.SubtaskInfo` inside `Module.java`) in all moved main sources and all 9 existing test files under `src/test/java/com/something/support/`.

**Interfaces:**
- Produces clean module packages matching PostgreSQL schemas 1:1.
- Existing `AuditService.log(String action, String username, String status)` now lives at `com.something.support.core.audit.AuditService`.
- Preserves all existing REST URLs and JSON contracts unchanged.

- [ ] **Step 1: Move Java files with `git mv` into the domain package directories**

Use `git mv` so git tracks renames cleanly. Create directories as needed under `src/main/java/com/something/support/{core,identity,sessions,kanban,analytics}`.

- [ ] **Step 2: Update `package` declarations, imports, inline FQNs, and `@Table(schema = ...)` / `columnDefinition` values across `src/main/java`**

Also check `Module.java` line 117 & 120 where `com.something.support.dto.KanbanBoardResponse.SubtaskInfo` is fully qualified, and verify zero references to old packages (`com.something.support.{config,controller,service,repository,entity,dto,enums}.`) or `schema = "EGS"` / `"EGS".module_status` remain in `src/main/`.

- [ ] **Step 3: Update imports in all 9 test files in `src/test/java/com/something/support/`**

Do not alter test assertions or behavior. Confirm `grep -rn 'schema = "EGS"\|"EGS"\.module_status\|com\.something\.support\.\(config\|controller\|service\|repository\|entity\|dto\|enums\)\.' src/` returns no matches.

- [ ] **Step 4: Verify compilation (without hitting live DB yet)**

Run: `mvn test-compile`
Expected: `BUILD SUCCESS` with zero compilation errors.

*(Note: full `mvn test` runs against PostgreSQL after `V6` is applied in Task 6, or immediately if `V6` is applied before Task 6. Keep Task 2 commit cleanly compiling first.)*

- [ ] **Step 5: Commit**

```bash
git add src/main/java src/test/java
git commit -m "refactor: reorganize backend into schema-aligned modular monolith"
```

---

### Task 3: Implement `core.maintenance` Domain Model & `MaintenanceService`

**Files:**
- Create: `src/main/java/com/something/support/core/maintenance/ServiceMaintenance.java`
- Create: `src/main/java/com/something/support/core/maintenance/ServiceMaintenanceRepository.java`
- Create: `src/main/java/com/something/support/core/maintenance/dto/MaintenanceStatusResponse.java`
- Create: `src/main/java/com/something/support/core/maintenance/dto/MaintenanceUpdateRequest.java`
- Create: `src/main/java/com/something/support/core/maintenance/MaintenanceService.java`
- Test: `src/test/java/com/something/support/core/maintenance/MaintenanceServiceTest.java`

**Interfaces:**
- Consumes: `com.something.support.core.audit.AuditService.log(String action, String username, String status)`.
- Produces:
  - `MaintenanceStatusResponse(String serviceKey, boolean enabled, String message, String updatedBy, LocalDateTime updatedAt)` (Java record)
  - `MaintenanceUpdateRequest(Boolean enabled, String message)` (Java record)
  - `MaintenanceService`:
    - `public static final long CACHE_TTL_MS = 5_000L;`
    - `public List<MaintenanceStatusResponse> getAllStatuses()`
    - `public Optional<MaintenanceStatusResponse> getStatus(String serviceKey)`
    - `public boolean isInMaintenance(String serviceKey)`
    - `public String getEffectiveMessage(String serviceKey)` (returns trimmed message if non-blank, otherwise `"<serviceKey> service is temporarily under maintenance."`)
    - `public MaintenanceStatusResponse updateStatus(String serviceKey, MaintenanceUpdateRequest request, String adminUsername)` (throws `400` if `request == null || request.enabled() == null`, `404` if `serviceKey` not found, persists, refreshes cache immediately, calls `auditService.log("MAINTENANCE_UPDATED: " + serviceKey + " enabled=" + request.enabled(), adminUsername, "SUCCESS")`)
  - Package-private or testable constructor accepting `Clock` (or `LongSupplier` epoch millis) so TTL expiry can be tested deterministically without `Thread.sleep`.

- [ ] **Step 1: Write failing unit tests in `MaintenanceServiceTest.java`**

Cover:
- `getStatus_cachesWithinTtl_andRefreshesAfterTtlExpires`: mock clock at `t=0`, call `getStatus("kanban")` twice → `repo.findAll()` called once; advance clock by `5001ms`, call again (with toggled DB row) → `repo.findAll()` called twice and returns updated value (covers Review Focus #5).
- `updateStatus_persistsRefreshesCacheAndAudits`: saves updated entity, immediately returns updated value without advancing clock, verifies `auditService.log("MAINTENANCE_UPDATED: kanban enabled=true", "admin", "SUCCESS")`.
- `updateStatus_unknownKey_throws404`: throws `ResponseStatusException` with `HttpStatus.NOT_FOUND`.
- `updateStatus_nullEnabled_throws400`: throws `ResponseStatusException` with `HttpStatus.BAD_REQUEST`.
- `updateStatus_blankOrNullMessage_keepsDefaultEffectiveMessage`: when DB message is `null` or `"   "`, `getEffectiveMessage("kanban")` returns `"kanban service is temporarily under maintenance."` (covers Review Focus #3).

- [ ] **Step 2: Run test to verify it fails**

Run: `mvn test -Dtest=MaintenanceServiceTest`
Expected: FAIL (classes not defined yet).

- [ ] **Step 3: Implement entity, repository, DTO records, and `MaintenanceService`**

- `ServiceMaintenance`: `@Entity`, `@Table(name = "service_maintenance", schema = "core")`, `@Id @Column(name = "service_key", length = 50) private String serviceKey;`, `enabled`, `message` (length 255), `updatedBy`, `updatedAt`.
- `ServiceMaintenanceRepository`: `extends JpaRepository<ServiceMaintenance, String>`.
- `MaintenanceService`: `volatile Snapshot` holding `Map<String, ServiceMaintenance>` (immutable copy sorted by key) + `long loadedAtMillis`; synchronize only the reload/update path (`synchronized void refreshSnapshot()`). Use `LongSupplier clock` (default `System::currentTimeMillis` via Spring-injected `@Autowired` constructor). Trim `message` on update; if `request.message() == null`, keep the existing `entity.getMessage()`.

- [ ] **Step 4: Run test to verify it passes**

Run: `mvn test -Dtest=MaintenanceServiceTest`
Expected: PASS (5 tests).

- [ ] **Step 5: Commit**

```bash
git add src/main/java/com/something/support/core/maintenance src/test/java/com/something/support/core/maintenance/MaintenanceServiceTest.java
git commit -m "feat: add ServiceMaintenance entity and cached MaintenanceService"
```

---

### Task 4: Implement `MaintenanceInterceptor` & Register in `WebMvcConfig`

**Files:**
- Create: `src/main/java/com/something/support/core/maintenance/MaintenanceInterceptor.java`
- Modify: `src/main/java/com/something/support/core/config/WebMvcConfig.java`
- Test: `src/test/java/com/something/support/core/maintenance/MaintenanceInterceptorTest.java`

**Interfaces:**
- Consumes: `MaintenanceService.getStatus(String serviceKey)`, `MaintenanceService.getEffectiveMessage(String serviceKey)`, Jackson 3 `tools.jackson.databind.ObjectMapper`.
- Produces: `MaintenanceInterceptor implements HandlerInterceptor`:
  - `static Optional<String> resolveServiceKey(String uri, String contextPath)` — strips `contextPath` (when non-empty and uri starts with it), matches exact segment boundary (`path.equals(prefix) || path.startsWith(prefix + "/")`):
    - `/api/users` → `"users"`
    - `/api/sessions` → `"sessions"`
    - `/api/kanban` → `"kanban"`
    - `/api/analytics` → `"analytics"`
    - `/api/auth`, `/api/maintenance`, `/api/admin/maintenance`, or anything else → `Optional.empty()`
  - On enabled service: sets HTTP `503`, `Content-Type: application/json;charset=UTF-8`, writes JSON via `ObjectMapper`: `{"service": key, "maintenance": true, "message": effectiveMessage}`, returns `false`.
- `WebMvcConfig`: injects `MaintenanceInterceptor` and overrides `addInterceptors(InterceptorRegistry registry)` to register it on `/api/**`.

- [ ] **Step 1: Write failing unit tests in `MaintenanceInterceptorTest.java`**

Use `MockHttpServletRequest` / `MockHttpServletResponse` and Mockito-mocked `MaintenanceService`:
- `resolveServiceKey_mapsKnownPrefixesWithAndWithoutContextPath`: verifies `/api/users`, `/api/users/ae`, `/egssupport/api/kanban/projects/1/board`, `/api/sessions`, `/api/analytics/modules`, and verifies `/api/users-extra` returns empty (covers Review Focus #2).
- `preHandle_exemptRoutes_neverBlocked`: `/api/auth/login`, `/api/maintenance`, `/api/admin/maintenance/kanban` always return `true` without even querying maintenance state.
- `preHandle_enabledService_returns503ValidJsonWithSpecialChars`: when message contains quotes/backslashes (`"We'll be \"back\" soon\\ish"`), response status is `503`, JSON parses cleanly via `tools.jackson.databind.ObjectMapper`, fields `service`, `maintenance`, `message` match exactly (covers Review Focus #1).
- `preHandle_disabledService_allowsRequest`: returns `true` and status remains `200`.
- `preHandle_blankMessage_usesDefaultMessage`: verifies default fallback message appears in JSON (covers Review Focus #3).

- [ ] **Step 2: Run test to verify it fails**

Run: `mvn test -Dtest=MaintenanceInterceptorTest`
Expected: FAIL (`MaintenanceInterceptor` not found).

- [ ] **Step 3: Implement `MaintenanceInterceptor` and register in `WebMvcConfig`**

Inject `MaintenanceService` and `ObjectMapper` (with `@RequiredArgsConstructor` — Spring Boot 4 auto-configures `tools.jackson.databind.ObjectMapper` bean; instantiate `new ObjectMapper()` only if context lacks one? Use Spring-injected `ObjectMapper` and pass `new ObjectMapper()` in unit test — verify in Task 5 integration test that Spring injects it cleanly).

- [ ] **Step 4: Run test to verify it passes**

Run: `mvn test -Dtest=MaintenanceInterceptorTest`
Expected: PASS (5 tests).

- [ ] **Step 5: Commit**

```bash
git add src/main/java/com/something/support/core/maintenance/MaintenanceInterceptor.java src/main/java/com/something/support/core/config/WebMvcConfig.java src/test/java/com/something/support/core/maintenance/MaintenanceInterceptorTest.java
git commit -m "feat: add MaintenanceInterceptor returning 503 for disabled services"
```

---

### Task 5: Add `MaintenanceController`, Security Rules & Integration Tests

**Files:**
- Create: `src/main/java/com/something/support/core/maintenance/MaintenanceController.java`
- Modify: `src/main/java/com/something/support/core/config/SecurityConfig.java`
- Test: `src/test/java/com/something/support/core/maintenance/MaintenanceControllerTest.java`

**Interfaces:**
- `GET /api/maintenance` → authenticated → `List<MaintenanceStatusResponse>`
- `PUT /api/admin/maintenance/{serviceKey}` → `ROLE_ADMIN` → `MaintenanceStatusResponse` (body `MaintenanceUpdateRequest`)
- `SecurityConfig`: add before `.requestMatchers("/api/**").authenticated()`:
  - `.requestMatchers(HttpMethod.GET, "/api/maintenance").authenticated()`
  - `.requestMatchers("/api/admin/maintenance/**").hasRole("ADMIN")`

- [ ] **Step 1: Implement `MaintenanceController` and update `SecurityConfig`**

`MaintenanceController` delegates `GET /api/maintenance` to `maintenanceService.getAllStatuses()` and `PUT /api/admin/maintenance/{serviceKey}` to `maintenanceService.updateStatus(serviceKey, request, auth.getName())`.

- [ ] **Step 2: Write `MaintenanceControllerTest.java`**

Follow the exact `@SpringBootTest(webEnvironment = RANDOM_PORT)` + `java.net.http.HttpClient` + `CookieManager` pattern used by `KanbanOperationsTest` and `AnalyticsControllerIntegrationTest`. Clean up by restoring `kanban` to `enabled = false` in `@AfterEach` (or `finally`) so DB state is never left dirty!

Tests to include:
- `unauthenticated_getMaintenance_returns401`
- `unauthenticated_kanbanDuringMaintenance_returns401_not503` *(covers Review Focus #4)*
- `devUser_canReadMaintenance_butCannotToggle` (`GET /api/maintenance` → `200`, `PUT /api/admin/maintenance/kanban` → `403`) *(covers Review Focus #4)*
- `admin_toggleKanbanOn_blocksOnlyKanban_andRestoreWorks`:
  - `PUT /api/admin/maintenance/kanban` `{ "enabled": true, "message": "Upgrading board" }` → `200`
  - `GET /api/kanban/projects` → `503` with `{"service":"kanban","maintenance":true,"message":"Upgrading board"}`
  - `GET /api/auth/me`, `GET /api/sessions`, `GET /api/users/ae` → `200`
  - `PUT /api/admin/maintenance/kanban` `{ "enabled": false }` → `200`
  - `GET /api/kanban/projects` → `200`
- `admin_unknownServiceKey_returns404`
- `admin_missingEnabledField_returns400`

- [ ] **Step 3: Verify test compiles**

Run: `mvn test-compile`
Expected: `BUILD SUCCESS`.

- [ ] **Step 4: Commit**

```bash
git add src/main/java/com/something/support/core/maintenance/MaintenanceController.java src/main/java/com/something/support/core/config/SecurityConfig.java src/test/java/com/something/support/core/maintenance/MaintenanceControllerTest.java
git commit -m "feat: add MaintenanceController admin API, security rules and tests"
```

---

### Task 6: Apply `V6` Migration, Run Full Suite & Verify Data Integrity

**Files:**
- None (verification only; fix any discovered issue inline and re-verify).

- [ ] **Step 1: Apply `V6__modular_schemas_and_maintenance.sql` to `egs_support`**

Run: `psql -U postgres -d egs_support -v ON_ERROR_STOP=1 -f src/main/resources/db/migration/V6__modular_schemas_and_maintenance.sql`
Expected: `BEGIN`, schema creations, `DO`, `CREATE TABLE`, `INSERT 0 4`, `COMMIT` with zero errors.

- [ ] **Step 2: Verify idempotency and exact row count preservation**

Re-run the exact same `psql` command to confirm idempotency (`INSERT 0 0`, zero errors).
Compare row counts across `identity."devSupport"`, `identity."generalSupport"`, `sessions.team_sessions`, `kanban.project`, `kanban.project_version`, `kanban.project_member`, `kanban.module`, `kanban.module_assignee`, `kanban.module_subtask`, and `core."Audits"` against the pre-migration snapshot from Task 1 Step 1 — every count must match 100% identically, and `"EGS"` must still exist (empty). Verify `core.service_maintenance` has 4 rows all with `enabled = false`.

- [ ] **Step 3: Run full test suite (`mvn test`)**

Run: `mvn test`
Expected: All 9 existing test classes + 3 new maintenance test classes PASS (`BUILD SUCCESS`, zero failures/errors). This simultaneously validates `spring.jpa.hibernate.ddl-auto=validate` against all 11 tables across the 4 schemas and confirms `tools.jackson.databind.ObjectMapper` injection in `MaintenanceInterceptor`.

- [ ] **Step 4: Confirm clean `git status` and review `git log`**

Verify `instructions.md` and `frontend/` are completely untouched and `core.service_maintenance` has all 4 keys set to `enabled = false`.

---

## Self-Review

1. **Spec coverage:**
   - Schema segregation (`identity`, `sessions`, `kanban`, `core`) + empty `"EGS"` retained + rollback SQL → Task 1.
   - Modular package layout (all 50 existing Java classes + `@Table(schema = ...)` + `Module.columnDefinition`) → Task 2.
   - `core.service_maintenance` entity, 5s TTL cache, instant refresh on `PUT`, audit logging → Task 3.
   - `MaintenanceInterceptor` route mapping, context-path stripping, exempt routes, `503` JSON → Task 4.
   - `GET /api/maintenance`, `PUT /api/admin/maintenance/{serviceKey}`, `SecurityConfig` rules → Task 5.
   - Row count parity, idempotency, `mvn test`, `ddl-auto=validate` → Task 6.
   - Out of scope (ticketing, frontend, `pom.xml`) → preserved in Global Constraints.
2. **Type & signature consistency:** Every package (`com.something.support.core.audit.AuditService`, `com.something.support.core.maintenance.*`), record field (`serviceKey`, `enabled`, `message`, `updatedBy`, `updatedAt`), Jackson 3 import (`tools.jackson.databind.ObjectMapper`), and endpoint matches across all tasks and the spec.
3. **Review Focus:** All 5 edge cases are listed once and explicitly pinned to tests in Tasks 3, 4, and 5.
4. **Note on `git commit` inside sandbox:** Remember `.git/` was read-only earlier in this sandbox; when executing the plan, commits may need `BypassSandbox: true` (or can be run by the user at the end).
