package com.something.support.ticketing.enums;

import com.fasterxml.jackson.annotation.JsonCreator;
import com.fasterxml.jackson.annotation.JsonValue;

public enum TicketPriority {
    LOW("Low"),
    MEDIUM("Medium"),
    HIGH("High");

    private final String value;

    TicketPriority(String value) {
        this.value = value;
    }

    @JsonValue
    public String getValue() {
        return value;
    }

    @JsonCreator
    public static TicketPriority fromValue(String raw) {
        if (raw == null || raw.isBlank()) {
            throw new IllegalArgumentException("Priority must not be blank");
        }
        String trimmed = raw.trim();
        for (TicketPriority priority : values()) {
            if (priority.value.equalsIgnoreCase(trimmed) || priority.name().equalsIgnoreCase(trimmed)) {
                return priority;
            }
        }
        throw new IllegalArgumentException("Invalid ticket priority: " + raw);
    }
}
