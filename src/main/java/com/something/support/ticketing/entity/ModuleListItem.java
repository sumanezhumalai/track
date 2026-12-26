package com.something.support.ticketing.entity;

import jakarta.persistence.*;
import lombok.*;

import java.time.LocalDateTime;

@Entity
@Table(name = "modulelist", schema = "ticketing")
@Data
@NoArgsConstructor
@AllArgsConstructor
@Builder
public class ModuleListItem {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    @Column(name = "modulelist_id")
    private Long modulelistId;

    @Column(name = "\"Moduletext\"", nullable = false, unique = true, length = 150)
    private String moduleText;

    @Column(name = "is_active", nullable = false)
    private boolean isActive;

    @Column(name = "created_by", length = 100)
    private String createdBy;

    @Column(name = "created_at", nullable = false)
    private LocalDateTime createdAt;
}
