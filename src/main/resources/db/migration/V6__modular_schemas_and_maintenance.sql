-- ============================================================
-- V6 — Modular Domain Schemas & Per-Service Maintenance Table
-- ============================================================
-- Creates lowercase, non-reserved schemas:
--   identity  -> "devSupport", "generalSupport"
--   sessions  -> team_sessions
--   kanban    -> module_status (ENUM), project, project_version,
--                project_member, module, module_assignee, module_subtask
--   core      -> "Audits", service_maintenance (NEW)
--
-- SAFE:
--   - All moves use metadata-only SET SCHEMA (zero row copy / loss).
--   - All existing PKs, sequences, indexes, unique constraints, and FKs
--     are preserved automatically by PostgreSQL.
--   - Existing table names are NOT renamed.
--   - Empty "EGS" schema is kept intact for clean rollback.
--   - Idempotent: guarded by pg_tables / pg_type checks + IF NOT EXISTS.
--
-- Rollback script is included as a commented block at the bottom.
-- ============================================================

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

    -- kanban ENUM (automatically stays attached to module.status)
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

-- ============================================================
-- ROLLBACK (run manually only when reverting to pre-V6 JAR)
-- ============================================================
-- BEGIN;
--
-- DO $$
-- DECLARE
--     tbl TEXT;
-- BEGIN
--     FOREACH tbl IN ARRAY ARRAY['devSupport', 'generalSupport'] LOOP
--         IF EXISTS (SELECT 1 FROM pg_tables WHERE schemaname = 'identity' AND tablename = tbl) THEN
--             EXECUTE format('ALTER TABLE identity.%I SET SCHEMA "EGS"', tbl);
--         END IF;
--     END LOOP;
--
--     IF EXISTS (SELECT 1 FROM pg_tables WHERE schemaname = 'sessions' AND tablename = 'team_sessions') THEN
--         EXECUTE 'ALTER TABLE sessions.team_sessions SET SCHEMA "EGS"';
--     END IF;
--
--     IF EXISTS (
--         SELECT 1 FROM pg_type t
--         JOIN pg_namespace n ON n.oid = t.typnamespace
--         WHERE n.nspname = 'kanban' AND t.typname = 'module_status'
--     ) THEN
--         EXECUTE 'ALTER TYPE kanban.module_status SET SCHEMA "EGS"';
--     END IF;
--
--     FOREACH tbl IN ARRAY ARRAY[
--         'project', 'project_version', 'project_member',
--         'module', 'module_assignee', 'module_subtask'
--     ] LOOP
--         IF EXISTS (SELECT 1 FROM pg_tables WHERE schemaname = 'kanban' AND tablename = tbl) THEN
--             EXECUTE format('ALTER TABLE kanban.%I SET SCHEMA "EGS"', tbl);
--         END IF;
--     END LOOP;
--
--     IF EXISTS (SELECT 1 FROM pg_tables WHERE schemaname = 'core' AND tablename = 'Audits') THEN
--         EXECUTE 'ALTER TABLE core."Audits" SET SCHEMA "EGS"';
--     END IF;
-- END $$;
--
-- DROP TABLE IF EXISTS core.service_maintenance;
--
-- COMMIT;
