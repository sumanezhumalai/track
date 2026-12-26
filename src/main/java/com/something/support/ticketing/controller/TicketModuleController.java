package com.something.support.ticketing.controller;

import com.something.support.ticketing.dto.ModuleListItemResponse;
import com.something.support.ticketing.dto.ModuleListRequest;
import com.something.support.ticketing.service.TicketModuleService;
import lombok.RequiredArgsConstructor;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.Authentication;
import org.springframework.web.bind.annotation.*;

import java.util.List;

@RestController
@RequestMapping("/api/tickets/modules")
@RequiredArgsConstructor
public class TicketModuleController {

    private final TicketModuleService moduleService;

    @GetMapping
    public List<ModuleListItemResponse> listModules(
            @RequestParam(defaultValue = "false") boolean includeInactive,
            Authentication auth
    ) {
        if (includeInactive && isAdmin(auth)) {
            return moduleService.listAll();
        }
        return moduleService.listActive();
    }

    @PostMapping
    public ResponseEntity<ModuleListItemResponse> createModule(
            @RequestBody ModuleListRequest req,
            Authentication auth
    ) {
        return ResponseEntity.status(HttpStatus.CREATED)
                .body(moduleService.create(req, auth.getName()));
    }

    @PutMapping("/{id}")
    public ModuleListItemResponse updateModule(
            @PathVariable Long id,
            @RequestBody ModuleListRequest req,
            Authentication auth
    ) {
        return moduleService.update(id, req, auth.getName());
    }

    @DeleteMapping("/{id}")
    public ResponseEntity<Void> deleteModule(
            @PathVariable Long id,
            Authentication auth
    ) {
        moduleService.delete(id, auth.getName());
        return ResponseEntity.noContent().build();
    }

    private boolean isAdmin(Authentication auth) {
        return auth != null && auth.getAuthorities().stream()
                .anyMatch(a -> a.getAuthority().equals("ROLE_ADMIN"));
    }
}
