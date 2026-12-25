package com.something.support.core.maintenance;

import com.something.support.core.audit.AuditService;
import com.something.support.core.maintenance.dto.MaintenanceStatusResponse;
import com.something.support.core.maintenance.dto.MaintenanceUpdateRequest;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.transaction.support.TransactionSynchronization;
import org.springframework.transaction.support.TransactionSynchronizationManager;
import org.springframework.web.server.ResponseStatusException;

import java.time.LocalDateTime;
import java.util.Comparator;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.function.LongSupplier;

@Service
public class MaintenanceService {

    public static final long CACHE_TTL_MS = 5_000L;
    public static final int MAX_MESSAGE_LENGTH = 255;

    private record Snapshot(Map<String, MaintenanceStatusResponse> byKey, long loadedAtMillis) {
    }

    private final ServiceMaintenanceRepository repository;
    private final AuditService auditService;
    private final LongSupplier clock;

    private volatile Snapshot snapshot;

    @Autowired
    public MaintenanceService(ServiceMaintenanceRepository repository, AuditService auditService) {
        this(repository, auditService, System::currentTimeMillis);
    }

    MaintenanceService(ServiceMaintenanceRepository repository, AuditService auditService, LongSupplier clock) {
        this.repository = repository;
        this.auditService = auditService;
        this.clock = clock;
    }

    public List<MaintenanceStatusResponse> getAllStatuses() {
        return List.copyOf(currentSnapshot().byKey().values());
    }

    public Optional<MaintenanceStatusResponse> getStatus(String serviceKey) {
        return Optional.ofNullable(currentSnapshot().byKey().get(serviceKey));
    }

    public boolean isInMaintenance(String serviceKey) {
        return getStatus(serviceKey).map(MaintenanceStatusResponse::enabled).orElse(false);
    }

    public String getEffectiveMessage(String serviceKey) {
        return getStatus(serviceKey)
                .map(MaintenanceStatusResponse::message)
                .filter(msg -> !msg.isBlank())
                .map(String::trim)
                .orElse(serviceKey + " service is temporarily under maintenance.");
    }

    @Transactional
    public MaintenanceStatusResponse updateStatus(String serviceKey, MaintenanceUpdateRequest request, String adminUsername) {
        if (request == null || request.enabled() == null) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Field 'enabled' is required.");
        }

        String normalizedMessage = null;
        if (request.message() != null) {
            String trimmed = request.message().trim();
            if (trimmed.length() > MAX_MESSAGE_LENGTH) {
                throw new ResponseStatusException(
                        HttpStatus.BAD_REQUEST, "Field 'message' must not exceed " + MAX_MESSAGE_LENGTH + " characters.");
            }
            normalizedMessage = trimmed.isEmpty() ? null : trimmed;
        }

        ServiceMaintenance entity = repository.findById(serviceKey)
                .orElseThrow(() -> new ResponseStatusException(
                        HttpStatus.NOT_FOUND, "Unknown service key: " + serviceKey));

        entity.setEnabled(request.enabled());
        if (request.message() != null) {
            entity.setMessage(normalizedMessage);
        }
        entity.setUpdatedBy(adminUsername);
        entity.setUpdatedAt(LocalDateTime.now());

        ServiceMaintenance saved = repository.save(entity);
        auditService.log("MAINTENANCE_UPDATED: " + serviceKey + " enabled=" + saved.isEnabled(), adminUsername, "SUCCESS");
        scheduleCacheRefresh();
        return toResponse(saved);
    }

    private void scheduleCacheRefresh() {
        if (TransactionSynchronizationManager.isSynchronizationActive()) {
            TransactionSynchronizationManager.registerSynchronization(new TransactionSynchronization() {
                @Override
                public void afterCommit() {
                    refreshSnapshot();
                }
            });
        } else {
            refreshSnapshot();
        }
    }

    private Snapshot currentSnapshot() {
        Snapshot current = snapshot;
        long now = clock.getAsLong();
        if (current == null || now - current.loadedAtMillis() >= CACHE_TTL_MS) {
            return refreshSnapshot();
        }
        return current;
    }

    private synchronized Snapshot refreshSnapshot() {
        List<ServiceMaintenance> rows = repository.findAll().stream()
                .sorted(Comparator.comparing(ServiceMaintenance::getServiceKey))
                .toList();
        Map<String, MaintenanceStatusResponse> map = new LinkedHashMap<>();
        for (ServiceMaintenance row : rows) {
            map.put(row.getServiceKey(), toResponse(row));
        }
        Snapshot refreshed = new Snapshot(Map.copyOf(map), clock.getAsLong());
        this.snapshot = refreshed;
        return refreshed;
    }

    private MaintenanceStatusResponse toResponse(ServiceMaintenance entity) {
        return new MaintenanceStatusResponse(
                entity.getServiceKey(),
                entity.isEnabled(),
                entity.getMessage(),
                entity.getUpdatedBy(),
                entity.getUpdatedAt()
        );
    }
}
