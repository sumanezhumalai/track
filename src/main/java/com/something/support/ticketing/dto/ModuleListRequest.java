package com.something.support.ticketing.dto;

public record ModuleListRequest(
        String moduleText,
        Boolean isActive
) {
}
