package com.something.support.ticketing.dto;

import java.time.LocalDateTime;

public record TicketAttachmentResponse(
        Long attachmentId,
        Long ticketId,
        String originalFilename,
        String contentType,
        long fileSize,
        String uploadedBy,
        LocalDateTime uploadedAt,
        boolean previewable
) {
}
