package com.something.support.ticketing.enums;

import jakarta.persistence.AttributeConverter;
import jakarta.persistence.Converter;

@Converter(autoApply = true)
public class TicketPriorityConverter implements AttributeConverter<TicketPriority, String> {

    @Override
    public String convertToDatabaseColumn(TicketPriority attribute) {
        return attribute == null ? null : attribute.getValue();
    }

    @Override
    public TicketPriority convertToEntityAttribute(String dbData) {
        if (dbData == null) {
            return null;
        }
        for (TicketPriority priority : TicketPriority.values()) {
            if (priority.getValue().equals(dbData)) {
                return priority;
            }
        }
        throw new IllegalArgumentException("Unknown persisted ticket priority: " + dbData);
    }
}
