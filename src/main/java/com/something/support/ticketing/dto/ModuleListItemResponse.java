package com.something.support.ticketing.dto;

import java.time.LocalDateTime;

public record ModuleListItemResponse(
        Long modulelistId,
        String moduleText,
        boolean isActive,
        String createdBy,
        LocalDateTime createdAt
) {
}
