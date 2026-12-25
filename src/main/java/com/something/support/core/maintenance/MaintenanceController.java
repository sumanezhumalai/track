package com.something.support.core.maintenance;

import com.something.support.core.maintenance.dto.MaintenanceStatusResponse;
import com.something.support.core.maintenance.dto.MaintenanceUpdateRequest;
import lombok.RequiredArgsConstructor;
import org.springframework.security.core.Authentication;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RestController;

import java.util.List;

@RestController
@RequiredArgsConstructor
public class MaintenanceController {

    private final MaintenanceService maintenanceService;

    @GetMapping("/api/maintenance")
    public List<MaintenanceStatusResponse> getAll() {
        return maintenanceService.getAllStatuses();
    }

    @PutMapping("/api/admin/maintenance/{serviceKey}")
    public MaintenanceStatusResponse update(
            @PathVariable String serviceKey,
            @RequestBody MaintenanceUpdateRequest request,
            Authentication auth) {
        return maintenanceService.updateStatus(serviceKey, request, auth.getName());
    }
}
