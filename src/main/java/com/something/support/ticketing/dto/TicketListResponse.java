package com.something.support.ticketing.dto;

import java.util.List;

public record TicketListResponse(
        List<TicketResponse> items,
        long filteredCount,
        long totalCreatedCount,
        long totalAssignedCount,
        int page,
        int size,
        int totalPages
) {
}
