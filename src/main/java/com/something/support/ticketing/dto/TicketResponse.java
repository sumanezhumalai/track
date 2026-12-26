package com.something.support.ticketing.dto;

import com.something.support.ticketing.enums.TicketPriority;
import com.something.support.ticketing.enums.TicketStatus;

import java.time.LocalDate;
import java.time.LocalDateTime;
import java.util.List;

public record TicketResponse(
        Long ticketId,
        Long projectId,
        String productName,
        Long modulelistId,
        String moduleText,
        Long versionId,
        String versionLabel,
        TicketPriority priority,
        String subject,
        String description,
        TicketStatus status,
        String createdBy,
        String assignedTo,
        boolean dbChanged,
        String remarks,
        LocalDate dueDate,
        LocalDateTime createdAt,
        LocalDateTime updatedAt,
        List<TicketAttachmentResponse> attachments
) {
}
