package com.something.support.core.maintenance.dto;

public record MaintenanceUpdateRequest(
        Boolean enabled,
        String message
) {
}
