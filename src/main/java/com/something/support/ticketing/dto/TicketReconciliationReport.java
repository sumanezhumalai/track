package com.something.support.ticketing.dto;

import java.util.List;

public record TicketReconciliationReport(
        List<MissingFileEntry> missingFiles,
        List<String> orphanFiles
) {
    public record MissingFileEntry(Long attachmentId, Long ticketId, String storedFilename) {
    }
}
