package com.something.support.ticketing.dto;

import com.something.support.ticketing.enums.TicketStatus;

public record TicketUpdateRequest(
        boolean statusProvided,
        TicketStatus status,
        boolean dbChangedProvided,
        Boolean dbChanged,
        boolean remarksProvided,
        String remarks,
        boolean versionIdProvided,
        Long versionId,
        String reason
) {
}
