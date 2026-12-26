package com.something.support.ticketing.service;

import lombok.extern.slf4j.Slf4j;
import org.springframework.stereotype.Service;

import java.util.List;

/**
 * Phase 1 notification boundary.
 * No in-app or email notification facility exists in this repository yet, so events are
 * logged at DEBUG level and can be wired to an in-app notification service in a follow-up.
 */
@Service
@Slf4j
public class TicketNotificationService {

    public void notifyTicketUpdated(Long ticketId, String creator, String actor, List<String> changedFields) {
        log.debug("Ticket notification boundary [UPDATED]: ticketId={}, creator={}, actor={}, fields={}",
                ticketId, creator, actor, changedFields);
    }

    public void notifyTicketReassigned(Long ticketId, String creator, String previousAssignee, String newAssignee, String actor) {
        log.debug("Ticket notification boundary [REASSIGNED]: ticketId={}, creator={}, from={}, to={}, actor={}",
                ticketId, creator, previousAssignee, newAssignee, actor);
    }

    public void notifyTicketStatusEvent(Long ticketId, String creator, String assignee, String actor, String eventType) {
        log.debug("Ticket notification boundary [{}]: ticketId={}, creator={}, assignee={}, actor={}",
                eventType, ticketId, creator, assignee, actor);
    }
}
