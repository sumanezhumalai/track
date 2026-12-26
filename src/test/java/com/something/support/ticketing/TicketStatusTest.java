package com.something.support.ticketing;

import com.something.support.ticketing.enums.TicketPriority;
import com.something.support.ticketing.enums.TicketPriorityConverter;
import com.something.support.ticketing.enums.TicketStatus;
import com.something.support.ticketing.enums.TicketStatusConverter;
import org.junit.jupiter.api.Test;

import static org.junit.jupiter.api.Assertions.*;

class TicketStatusTest {

    @Test
    void statusConverter_roundTripsExactDisplayValues() {
        TicketStatusConverter converter = new TicketStatusConverter();
        assertEquals("Open", converter.convertToDatabaseColumn(TicketStatus.OPEN));
        assertEquals("In Progress", converter.convertToDatabaseColumn(TicketStatus.IN_PROGRESS));
        assertEquals("In Review", converter.convertToDatabaseColumn(TicketStatus.IN_REVIEW));
        assertEquals("In Testing", converter.convertToDatabaseColumn(TicketStatus.IN_TESTING));
        assertEquals("Reopened", converter.convertToDatabaseColumn(TicketStatus.REOPENED));
        assertEquals("Blocked", converter.convertToDatabaseColumn(TicketStatus.BLOCKED));
        assertEquals("Resolved", converter.convertToDatabaseColumn(TicketStatus.RESOLVED));
        assertEquals("Closed", converter.convertToDatabaseColumn(TicketStatus.CLOSED));

        for (TicketStatus status : TicketStatus.values()) {
            assertEquals(status, converter.convertToEntityAttribute(converter.convertToDatabaseColumn(status)));
        }
    }

    @Test
    void priorityConverter_roundTripsExactDisplayValues() {
        TicketPriorityConverter converter = new TicketPriorityConverter();
        assertEquals("Low", converter.convertToDatabaseColumn(TicketPriority.LOW));
        assertEquals("Medium", converter.convertToDatabaseColumn(TicketPriority.MEDIUM));
        assertEquals("High", converter.convertToDatabaseColumn(TicketPriority.HIGH));

        for (TicketPriority priority : TicketPriority.values()) {
            assertEquals(priority, converter.convertToEntityAttribute(converter.convertToDatabaseColumn(priority)));
        }
    }

    @Test
    void assigneeTransitions_enforceLifecycleMatrix() {
        assertTrue(TicketStatus.OPEN.canAssigneeTransitionTo(TicketStatus.IN_PROGRESS));
        assertFalse(TicketStatus.OPEN.canAssigneeTransitionTo(TicketStatus.RESOLVED));
        assertFalse(TicketStatus.OPEN.canAssigneeTransitionTo(TicketStatus.CLOSED));

        assertTrue(TicketStatus.IN_PROGRESS.canAssigneeTransitionTo(TicketStatus.IN_REVIEW));
        assertTrue(TicketStatus.IN_PROGRESS.canAssigneeTransitionTo(TicketStatus.BLOCKED));
        assertTrue(TicketStatus.IN_PROGRESS.canAssigneeTransitionTo(TicketStatus.RESOLVED));
        assertFalse(TicketStatus.IN_PROGRESS.canAssigneeTransitionTo(TicketStatus.CLOSED));

        assertTrue(TicketStatus.IN_REVIEW.canAssigneeTransitionTo(TicketStatus.IN_TESTING));
        assertTrue(TicketStatus.IN_REVIEW.canAssigneeTransitionTo(TicketStatus.IN_PROGRESS));
        assertTrue(TicketStatus.IN_REVIEW.canAssigneeTransitionTo(TicketStatus.BLOCKED));

        assertTrue(TicketStatus.IN_TESTING.canAssigneeTransitionTo(TicketStatus.RESOLVED));
        assertTrue(TicketStatus.IN_TESTING.canAssigneeTransitionTo(TicketStatus.REOPENED));

        assertTrue(TicketStatus.BLOCKED.canAssigneeTransitionTo(TicketStatus.IN_PROGRESS));
        assertTrue(TicketStatus.REOPENED.canAssigneeTransitionTo(TicketStatus.IN_PROGRESS));

        // Terminal for assignee work updates (handled by /confirm and /reopen endpoints)
        assertFalse(TicketStatus.RESOLVED.canAssigneeTransitionTo(TicketStatus.CLOSED));
        assertFalse(TicketStatus.RESOLVED.canAssigneeTransitionTo(TicketStatus.REOPENED));
        assertFalse(TicketStatus.CLOSED.canAssigneeTransitionTo(TicketStatus.REOPENED));
        assertFalse(TicketStatus.CLOSED.canAssigneeTransitionTo(TicketStatus.IN_PROGRESS));
    }
}
