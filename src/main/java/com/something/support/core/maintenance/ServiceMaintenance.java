package com.something.support.core.maintenance;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.Id;
import jakarta.persistence.Table;
import lombok.AllArgsConstructor;
import lombok.Builder;
import lombok.Data;
import lombok.NoArgsConstructor;

import java.time.LocalDateTime;

@Entity
@Table(name = "service_maintenance", schema = "core")
@Data
@NoArgsConstructor
@AllArgsConstructor
@Builder
public class ServiceMaintenance {

    @Id
    @Column(name = "service_key", length = 50, nullable = false)
    private String serviceKey;

    @Column(nullable = false)
    private boolean enabled;

    @Column(length = 255)
    private String message;

    @Column(name = "updated_by", length = 100)
    private String updatedBy;

    @Column(name = "updated_at", nullable = false)
    private LocalDateTime updatedAt;
}
