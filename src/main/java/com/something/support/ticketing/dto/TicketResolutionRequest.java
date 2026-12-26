package com.something.support.ticketing.dto;

public record TicketResolutionRequest(
        String decision,
        String comment
) {
}
