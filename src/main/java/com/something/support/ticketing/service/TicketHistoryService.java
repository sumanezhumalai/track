package com.something.support.ticketing.service;

import com.something.support.ticketing.dto.TicketHistoryResponse;
import com.something.support.ticketing.entity.TicketHistory;
import com.something.support.ticketing.repository.TicketHistoryRepository;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;

import java.time.LocalDateTime;
import java.util.List;

/**
 * Append-only ticket change history service. No update or delete operations are exposed.
 */
@Service
@RequiredArgsConstructor
public class TicketHistoryService {

    private final TicketHistoryRepository historyRepository;

    public TicketHistory record(
            Long ticketId,
            String actor,
            String eventType,
            String fieldName,
            String oldValue,
            String newValue,
            String comment,
            LocalDateTime timestamp
    ) {
        return historyRepository.save(TicketHistory.builder()
                .ticketId(ticketId)
                .actor(actor)
                .eventType(eventType)
                .fieldName(fieldName)
                .oldValue(oldValue)
                .newValue(newValue)
                .comment(comment)
                .createdAt(timestamp != null ? timestamp : LocalDateTime.now())
                .build());
    }

    public List<TicketHistoryResponse> getHistoryForTicket(Long ticketId) {
        return historyRepository.findAllByTicketIdOrderByCreatedAtDescHistoryIdDesc(ticketId).stream()
                .map(h -> new TicketHistoryResponse(
                        h.getHistoryId(),
                        h.getTicketId(),
                        h.getActor(),
                        h.getEventType(),
                        h.getFieldName(),
                        h.getOldValue(),
                        h.getNewValue(),
                        h.getComment(),
                        h.getCreatedAt()
                ))
                .toList();
    }
}
