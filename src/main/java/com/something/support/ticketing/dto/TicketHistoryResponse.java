package com.something.support.ticketing.dto;

import java.time.LocalDateTime;

public record TicketHistoryResponse(
        Long historyId,
        Long ticketId,
        String actor,
        String eventType,
        String fieldName,
        String oldValue,
        String newValue,
        String comment,
        LocalDateTime createdAt
) {
}
