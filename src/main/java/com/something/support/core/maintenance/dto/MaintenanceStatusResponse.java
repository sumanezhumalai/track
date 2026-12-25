package com.something.support.core.maintenance.dto;

import java.time.LocalDateTime;

public record MaintenanceStatusResponse(
        String serviceKey,
        boolean enabled,
        String message,
        String updatedBy,
        LocalDateTime updatedAt
) {
}
