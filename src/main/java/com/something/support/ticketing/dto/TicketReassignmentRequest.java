package com.something.support.ticketing.dto;

public record TicketReassignmentRequest(
        String assignedTo,
        String reason
) {
}
