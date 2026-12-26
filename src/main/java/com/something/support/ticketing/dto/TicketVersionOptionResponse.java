package com.something.support.ticketing.dto;

public record TicketVersionOptionResponse(
        Long versionId,
        Long projectId,
        Integer versionNumber,
        String label
) {
}
