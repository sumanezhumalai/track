package com.something.support.ticketing.enums;

import com.fasterxml.jackson.annotation.JsonCreator;
import com.fasterxml.jackson.annotation.JsonValue;

import java.util.EnumMap;
import java.util.EnumSet;
import java.util.Map;
import java.util.Set;

public enum TicketStatus {
    OPEN("Open"),
    IN_PROGRESS("In Progress"),
    IN_REVIEW("In Review"),
    IN_TESTING("In Testing"),
    REOPENED("Reopened"),
    BLOCKED("Blocked"),
    RESOLVED("Resolved"),
    CLOSED("Closed");

    private static final Map<TicketStatus, Set<TicketStatus>> ASSIGNEE_TRANSITIONS = new EnumMap<>(TicketStatus.class);

    static {
        ASSIGNEE_TRANSITIONS.put(OPEN, EnumSet.of(IN_PROGRESS));
        ASSIGNEE_TRANSITIONS.put(IN_PROGRESS, EnumSet.of(IN_REVIEW, BLOCKED, RESOLVED));
        ASSIGNEE_TRANSITIONS.put(IN_REVIEW, EnumSet.of(IN_TESTING, IN_PROGRESS, BLOCKED));
        ASSIGNEE_TRANSITIONS.put(IN_TESTING, EnumSet.of(RESOLVED, REOPENED));
        ASSIGNEE_TRANSITIONS.put(BLOCKED, EnumSet.of(IN_PROGRESS, IN_REVIEW, IN_TESTING));
        ASSIGNEE_TRANSITIONS.put(REOPENED, EnumSet.of(IN_PROGRESS));
        // RESOLVED -> CLOSED / REOPENED is performed by creator/requester via /confirm.
        ASSIGNEE_TRANSITIONS.put(RESOLVED, EnumSet.noneOf(TicketStatus.class));
        // CLOSED -> REOPENED is performed by ADMIN via /reopen.
        ASSIGNEE_TRANSITIONS.put(CLOSED, EnumSet.noneOf(TicketStatus.class));
    }

    private final String value;

    TicketStatus(String value) {
        this.value = value;
    }

    @JsonValue
    public String getValue() {
        return value;
    }

    public boolean canAssigneeTransitionTo(TicketStatus target) {
        if (target == null) {
            return false;
        }
        return ASSIGNEE_TRANSITIONS.getOrDefault(this, Set.of()).contains(target);
    }

    @JsonCreator
    public static TicketStatus fromValue(String raw) {
        if (raw == null || raw.isBlank()) {
            throw new IllegalArgumentException("Status must not be blank");
        }
        String trimmed = raw.trim();
        for (TicketStatus status : values()) {
            if (status.value.equalsIgnoreCase(trimmed) || status.name().equalsIgnoreCase(trimmed)) {
                return status;
            }
        }
        throw new IllegalArgumentException("Invalid ticket status: " + raw);
    }
}
