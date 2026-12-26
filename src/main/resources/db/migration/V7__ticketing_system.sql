-- ============================================================
-- V7 — Isolated Developer Support Ticketing System Schema
-- ============================================================
-- Creates the isolated `ticketing` schema and four new tables:
--   ticketing.modulelist
--   ticketing.ticket
--   ticketing.ticket_attachment
--   ticketing.ticket_history
--
-- SAFE:
--   - Does NOT ALTER, DROP, UPDATE, DELETE, INSERT, or lock any
--     existing table, record, or kanban.module_status ENUM.
--   - Uses ON DELETE SET NULL for master-table FKs so existing
--     project/version delete workflows continue unaffected.
--   - Idempotent: safe to re-run via psql.
-- ============================================================

BEGIN;

-- 0. Create isolated ticketing schema
CREATE SCHEMA IF NOT EXISTS ticketing;

-- 1. Standalone module dropdown catalog (NOT Kanban kanban.module)
CREATE TABLE IF NOT EXISTS ticketing.modulelist (
    modulelist_id BIGSERIAL PRIMARY KEY,
    "Moduletext"  VARCHAR(150) NOT NULL UNIQUE,
    is_active     BOOLEAN NOT NULL DEFAULT TRUE,
    created_by    VARCHAR(100),
    created_at    TIMESTAMP NOT NULL DEFAULT NOW()
);

CREATE UNIQUE INDEX IF NOT EXISTS uq_modulelist_text_lower
    ON ticketing.modulelist (LOWER("Moduletext"));

-- 2. Developer support tickets
CREATE TABLE IF NOT EXISTS ticketing.ticket (
    ticket_id     BIGSERIAL PRIMARY KEY,
    project_id    BIGINT REFERENCES kanban.project(project_id) ON DELETE SET NULL,
    product_name  VARCHAR(150) NOT NULL,
    modulelist_id BIGINT REFERENCES ticketing.modulelist(modulelist_id) ON DELETE SET NULL,
    module_text   VARCHAR(150) NOT NULL,
    version_id    BIGINT REFERENCES kanban.project_version(version_id) ON DELETE SET NULL,
    version_label VARCHAR(50),
    priority      VARCHAR(10) NOT NULL
                  CHECK (priority IN ('Low', 'Medium', 'High')),
    subject       VARCHAR(255) NOT NULL,
    description   TEXT NOT NULL,
    status        VARCHAR(30) NOT NULL DEFAULT 'Open'
                  CHECK (status IN (
                      'Open', 'In Progress', 'In Review', 'In Testing',
                      'Reopened', 'Blocked', 'Resolved', 'Closed'
                  )),
    created_by    VARCHAR(100) NOT NULL,
    assigned_to   VARCHAR(100) NOT NULL,
    db_changed    BOOLEAN NOT NULL DEFAULT FALSE,
    remarks       TEXT,
    due_date      DATE,
    created_at    TIMESTAMP NOT NULL DEFAULT NOW(),
    updated_at    TIMESTAMP NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_ticket_created_by_created_at
    ON ticketing.ticket (created_by, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_ticket_assigned_to_created_at
    ON ticketing.ticket (assigned_to, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_ticket_version_id
    ON ticketing.ticket (version_id);
CREATE INDEX IF NOT EXISTS idx_ticket_version_label
    ON ticketing.ticket (version_label);
CREATE INDEX IF NOT EXISTS idx_ticket_updated_at
    ON ticketing.ticket (updated_at DESC);
CREATE INDEX IF NOT EXISTS idx_ticket_status
    ON ticketing.ticket (status);
CREATE INDEX IF NOT EXISTS idx_ticket_due_date
    ON ticketing.ticket (due_date);

-- 3. Attachment metadata only; file bytes are stored on the filesystem.
CREATE TABLE IF NOT EXISTS ticketing.ticket_attachment (
    attachment_id     BIGSERIAL PRIMARY KEY,
    ticket_id         BIGINT NOT NULL
                      REFERENCES ticketing.ticket(ticket_id) ON DELETE CASCADE,
    original_filename VARCHAR(255) NOT NULL,
    stored_filename   VARCHAR(255) NOT NULL UNIQUE,
    content_type      VARCHAR(120) NOT NULL,
    file_size         BIGINT NOT NULL CHECK (file_size > 0),
    uploaded_by       VARCHAR(100) NOT NULL,
    uploaded_at       TIMESTAMP NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_ticket_attachment_ticket_id
    ON ticketing.ticket_attachment (ticket_id);

-- 4. Immutable ticket-level change history
CREATE TABLE IF NOT EXISTS ticketing.ticket_history (
    history_id   BIGSERIAL PRIMARY KEY,
    ticket_id    BIGINT NOT NULL
                 REFERENCES ticketing.ticket(ticket_id) ON DELETE CASCADE,
    actor        VARCHAR(100) NOT NULL,
    event_type   VARCHAR(40) NOT NULL,
    field_name   VARCHAR(80),
    old_value    TEXT,
    new_value    TEXT,
    comment      TEXT,
    created_at   TIMESTAMP NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_ticket_history_ticket_created
    ON ticketing.ticket_history (ticket_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_ticket_history_actor_created
    ON ticketing.ticket_history (actor, created_at DESC);

COMMIT;

-- ============================================================
-- EMERGENCY ROLLBACK (run manually only with explicit approval;
-- permanently deletes all ticketing data and attachment metadata)
-- ============================================================
-- BEGIN;
-- DROP TABLE IF EXISTS ticketing.ticket_attachment;
-- DROP TABLE IF EXISTS ticketing.ticket_history;
-- DROP TABLE IF EXISTS ticketing.ticket;
-- DROP TABLE IF EXISTS ticketing.modulelist;
-- DELETE FROM core.service_maintenance WHERE service_key = 'tickets';
-- COMMIT;
