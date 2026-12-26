package com.something.support.ticketing.dto;

import java.time.LocalDate;

public record TicketDueDateRequest(
        LocalDate dueDate,
        String reason
) {
}
