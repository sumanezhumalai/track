package com.something.support.ticketing.dto;

public record TicketCountsResponse(
        long createdCount,
        long assignedCount
) {
}
