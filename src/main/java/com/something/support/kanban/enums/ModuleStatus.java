package com.something.support.kanban.enums;

/**
 * Kanban column states — mirrors the Postgres ENUM kanban.module_status exactly.
 * Values must match the DB ENUM labels: 'ToBeDone', 'start', 'testing', 'production'.
 */
public enum ModuleStatus {
    ToBeDone,
    start,
    testing,
    production
}
