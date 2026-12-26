package com.something.support.ticketing.entity;

import com.something.support.ticketing.enums.TicketPriority;
import com.something.support.ticketing.enums.TicketPriorityConverter;
import com.something.support.ticketing.enums.TicketStatus;
import com.something.support.ticketing.enums.TicketStatusConverter;
import jakarta.persistence.*;
import lombok.*;

import java.time.LocalDate;
import java.time.LocalDateTime;

@Entity
@Table(name = "ticket", schema = "ticketing")
@Data
@NoArgsConstructor
@AllArgsConstructor
@Builder
public class Ticket {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    @Column(name = "ticket_id")
    private Long ticketId;

    /** Nullable FK to kanban.project (ON DELETE SET NULL). Stored as raw ID to keep modules decoupled. */
    @Column(name = "project_id")
    private Long projectId;

    @Column(name = "product_name", nullable = false, length = 150)
    private String productName;

    /** Nullable FK to ticketing.modulelist (ON DELETE SET NULL). */
    @Column(name = "modulelist_id")
    private Long modulelistId;

    @Column(name = "module_text", nullable = false, length = 150)
    private String moduleText;

    /** Nullable FK to kanban.project_version (ON DELETE SET NULL). Stored as raw ID to keep modules decoupled. */
    @Column(name = "version_id")
    private Long versionId;

    @Column(name = "version_label", length = 50)
    private String versionLabel;

    @Convert(converter = TicketPriorityConverter.class)
    @Column(name = "priority", nullable = false, length = 10)
    private TicketPriority priority;

    @Column(name = "subject", nullable = false, length = 255)
    private String subject;

    @Column(name = "description", nullable = false, columnDefinition = "TEXT")
    private String description;

    @Convert(converter = TicketStatusConverter.class)
    @Column(name = "status", nullable = false, length = 30)
    private TicketStatus status;

    @Column(name = "created_by", nullable = false, length = 100)
    private String createdBy;

    @Column(name = "assigned_to", nullable = false, length = 100)
    private String assignedTo;

    @Column(name = "db_changed", nullable = false)
    private boolean dbChanged;

    @Column(name = "remarks", columnDefinition = "TEXT")
    private String remarks;

    @Column(name = "due_date")
    private LocalDate dueDate;

    @Column(name = "created_at", nullable = false)
    private LocalDateTime createdAt;

    @Column(name = "updated_at", nullable = false)
    private LocalDateTime updatedAt;
}
