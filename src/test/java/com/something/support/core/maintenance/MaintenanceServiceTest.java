package com.something.support.core.maintenance;

import com.something.support.core.audit.AuditService;
import com.something.support.core.maintenance.dto.MaintenanceStatusResponse;
import com.something.support.core.maintenance.dto.MaintenanceUpdateRequest;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.http.HttpStatus;
import org.springframework.web.server.ResponseStatusException;

import java.time.LocalDateTime;
import java.util.List;
import java.util.Optional;
import java.util.concurrent.atomic.AtomicLong;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.*;

@ExtendWith(MockitoExtension.class)
class MaintenanceServiceTest {

    @Mock
    ServiceMaintenanceRepository repo;

    @Mock
    AuditService auditService;

    private ServiceMaintenance entry(String key, boolean enabled, String message) {
        return ServiceMaintenance.builder()
                .serviceKey(key)
                .enabled(enabled)
                .message(message)
                .updatedBy("system")
                .updatedAt(LocalDateTime.of(2026, 12, 25, 10, 0))
                .build();
    }

    @Test
    void getStatus_cachesWithinTtl_andRefreshesAfterTtlExpires() {
        AtomicLong now = new AtomicLong(1_000L);
        MaintenanceService service = new MaintenanceService(repo, auditService, now::get);

        when(repo.findAll())
                .thenReturn(List.of(entry("kanban", false, "Down for updates")))
                .thenReturn(List.of(entry("kanban", true, "Down for updates")));

        Optional<MaintenanceStatusResponse> first = service.getStatus("kanban");
        Optional<MaintenanceStatusResponse> second = service.getStatus("kanban");

        assertTrue(first.isPresent());
        assertFalse(first.get().enabled());
        assertFalse(second.orElseThrow().enabled());
        verify(repo, times(1)).findAll();

        now.addAndGet(MaintenanceService.CACHE_TTL_MS + 1);

        Optional<MaintenanceStatusResponse> afterTtl = service.getStatus("kanban");
        assertTrue(afterTtl.orElseThrow().enabled());
        verify(repo, times(2)).findAll();
    }

    @Test
    void updateStatus_persistsRefreshesCacheAndAudits() {
        AtomicLong now = new AtomicLong(1_000L);
        MaintenanceService service = new MaintenanceService(repo, auditService, now::get);

        ServiceMaintenance existing = entry("kanban", false, "Old message");
        when(repo.findById("kanban")).thenReturn(Optional.of(existing));
        when(repo.save(any(ServiceMaintenance.class))).thenAnswer(inv -> inv.getArgument(0));
        when(repo.findAll()).thenReturn(List.of(existing));

        // Prime cache
        assertFalse(service.isInMaintenance("kanban"));

        MaintenanceStatusResponse updated = service.updateStatus(
                "kanban",
                new MaintenanceUpdateRequest(true, "  Upgrading board  "),
                "admin"
        );

        assertTrue(updated.enabled());
        assertEquals("Upgrading board", updated.message());
        assertEquals("admin", updated.updatedBy());
        assertNotNull(updated.updatedAt());

        // Cache refreshed immediately without advancing clock
        assertTrue(service.isInMaintenance("kanban"));
        verify(repo, times(2)).findAll();
        verify(auditService).log("MAINTENANCE_UPDATED: kanban enabled=true", "admin", "SUCCESS");
    }

    @Test
    void updateStatus_unknownKey_throws404() {
        MaintenanceService service = new MaintenanceService(repo, auditService, System::currentTimeMillis);
        when(repo.findById("unknown")).thenReturn(Optional.empty());

        ResponseStatusException ex = assertThrows(
                ResponseStatusException.class,
                () -> service.updateStatus("unknown", new MaintenanceUpdateRequest(true, null), "admin")
        );
        assertEquals(HttpStatus.NOT_FOUND, ex.getStatusCode());
        verify(repo, never()).save(any());
        verifyNoInteractions(auditService);
    }

    @Test
    void updateStatus_nullEnabled_throws400() {
        MaintenanceService service = new MaintenanceService(repo, auditService, System::currentTimeMillis);

        ResponseStatusException ex = assertThrows(
                ResponseStatusException.class,
                () -> service.updateStatus("kanban", new MaintenanceUpdateRequest(null, "msg"), "admin")
        );
        assertEquals(HttpStatus.BAD_REQUEST, ex.getStatusCode());
        verify(repo, never()).findById(any());
        verifyNoInteractions(auditService);
    }

    @Test
    void getEffectiveMessage_blankOrNullMessage_usesDefaultFallback() {
        MaintenanceService service = new MaintenanceService(repo, auditService, System::currentTimeMillis);
        when(repo.findAll()).thenReturn(List.of(
                entry("kanban", true, "   "),
                entry("sessions", true, null)
        ));

        assertEquals("kanban service is temporarily under maintenance.", service.getEffectiveMessage("kanban"));
        assertEquals("sessions service is temporarily under maintenance.", service.getEffectiveMessage("sessions"));
    }

    @Test
    void updateStatus_messageTooLong_throws400() {
        MaintenanceService service = new MaintenanceService(repo, auditService, System::currentTimeMillis);
        String overLimit = "a".repeat(256);

        ResponseStatusException ex = assertThrows(
                ResponseStatusException.class,
                () -> service.updateStatus("kanban", new MaintenanceUpdateRequest(true, overLimit), "admin")
        );
        assertEquals(HttpStatus.BAD_REQUEST, ex.getStatusCode());
        verify(repo, never()).save(any());
        verifyNoInteractions(auditService);
    }

    @Test
    void updateStatus_whenAuditThrows_doesNotRefreshCacheBeforeCommit() {
        AtomicLong now = new AtomicLong(1_000L);
        MaintenanceService service = new MaintenanceService(repo, auditService, now::get);

        ServiceMaintenance existing = entry("kanban", false, "Old");
        when(repo.findById("kanban")).thenReturn(Optional.of(existing));
        when(repo.save(any(ServiceMaintenance.class))).thenAnswer(inv -> inv.getArgument(0));
        when(repo.findAll()).thenReturn(List.of(entry("kanban", false, "Old")));
        doThrow(new RuntimeException("audit failed"))
                .when(auditService).log(anyString(), anyString(), anyString());

        assertFalse(service.isInMaintenance("kanban"));

        assertThrows(RuntimeException.class,
                () -> service.updateStatus("kanban", new MaintenanceUpdateRequest(true, "New"), "admin"));

        // Cache was NOT refreshed before commit failed; still reflects old state
        assertFalse(service.isInMaintenance("kanban"));
        verify(repo, times(1)).findAll();
    }

    @Test
    void updateStatus_withActiveTransaction_refreshesOnlyAfterCommit() {
        AtomicLong now = new AtomicLong(1_000L);
        MaintenanceService service = new MaintenanceService(repo, auditService, now::get);

        ServiceMaintenance existing = entry("kanban", false, "Old");
        when(repo.findById("kanban")).thenReturn(Optional.of(existing));
        when(repo.save(any(ServiceMaintenance.class))).thenAnswer(inv -> inv.getArgument(0));
        when(repo.findAll())
                .thenReturn(List.of(entry("kanban", false, "Old")))
                .thenReturn(List.of(entry("kanban", true, "New")));

        // Prime cache
        assertFalse(service.isInMaintenance("kanban"));

        org.springframework.transaction.support.TransactionSynchronizationManager.initSynchronization();
        try {
            service.updateStatus("kanban", new MaintenanceUpdateRequest(true, "New"), "admin");
            // Not yet committed -> cache still not refreshed
            assertFalse(service.isInMaintenance("kanban"));
            verify(repo, times(1)).findAll();

            // Simulate commit
            org.springframework.transaction.support.TransactionSynchronizationManager.getSynchronizations()
                    .forEach(org.springframework.transaction.support.TransactionSynchronization::afterCommit);

            assertTrue(service.isInMaintenance("kanban"));
            verify(repo, times(2)).findAll();
        } finally {
            org.springframework.transaction.support.TransactionSynchronizationManager.clearSynchronization();
        }
    }
}
