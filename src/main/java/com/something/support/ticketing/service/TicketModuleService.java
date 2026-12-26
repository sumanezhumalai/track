package com.something.support.ticketing.service;

import com.something.support.core.audit.AuditService;
import com.something.support.ticketing.dto.ModuleListItemResponse;
import com.something.support.ticketing.dto.ModuleListRequest;
import com.something.support.ticketing.entity.ModuleListItem;
import com.something.support.ticketing.repository.ModuleListRepository;
import lombok.RequiredArgsConstructor;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.LocalDateTime;
import java.util.List;

@Service
@RequiredArgsConstructor
public class TicketModuleService {

    private static final int MAX_MODULE_LENGTH = 150;

    private final ModuleListRepository moduleListRepository;
    private final AuditService auditService;

    public List<ModuleListItemResponse> listActive() {
        return moduleListRepository.findAllActiveSorted().stream()
                .map(this::toResponse)
                .toList();
    }

    public List<ModuleListItemResponse> listAll() {
        return moduleListRepository.findAllSorted().stream()
                .map(this::toResponse)
                .toList();
    }

    @Transactional
    public ModuleListItemResponse create(ModuleListRequest request, String actor) {
        String text = validateModuleText(request != null ? request.moduleText() : null);
        if (moduleListRepository.existsByModuleTextIgnoreCase(text)) {
            throw new TicketApiException(HttpStatus.CONFLICT, "MODULE_DUPLICATE",
                    "Module already exists: " + text);
        }

        ModuleListItem saved = moduleListRepository.save(ModuleListItem.builder()
                .moduleText(text)
                .isActive(request == null || request.isActive() == null || request.isActive())
                .createdBy(actor)
                .createdAt(LocalDateTime.now())
                .build());

        auditService.log(capAudit("TICKET_MODULE_CREATED: " + saved.getModuleText()), actor, "SUCCESS");
        return toResponse(saved);
    }

    @Transactional
    public ModuleListItemResponse update(Long modulelistId, ModuleListRequest request, String actor) {
        ModuleListItem item = moduleListRepository.findById(modulelistId)
                .orElseThrow(() -> new TicketApiException(HttpStatus.NOT_FOUND, "MODULE_NOT_FOUND",
                        "Module not found: " + modulelistId));

        if (request == null || (request.moduleText() == null && request.isActive() == null)) {
            throw new TicketApiException(HttpStatus.BAD_REQUEST, "INVALID_REQUEST",
                    "At least one of moduleText or isActive must be provided.");
        }

        if (request.moduleText() != null) {
            String trimmed = validateModuleText(request.moduleText());
            moduleListRepository.findByModuleTextIgnoreCase(trimmed).ifPresent(existing -> {
                if (!existing.getModulelistId().equals(modulelistId)) {
                    throw new TicketApiException(HttpStatus.CONFLICT, "MODULE_DUPLICATE",
                            "Module already exists: " + trimmed);
                }
            });
            item.setModuleText(trimmed);
        }

        if (request.isActive() != null) {
            item.setActive(request.isActive());
        }

        ModuleListItem saved = moduleListRepository.save(item);
        auditService.log(capAudit("TICKET_MODULE_UPDATED: " + saved.getModuleText()), actor, "SUCCESS");
        return toResponse(saved);
    }

    @Transactional
    public void delete(Long modulelistId, String actor) {
        ModuleListItem item = moduleListRepository.findById(modulelistId)
                .orElseThrow(() -> new TicketApiException(HttpStatus.NOT_FOUND, "MODULE_NOT_FOUND",
                        "Module not found: " + modulelistId));

        String name = item.getModuleText();
        moduleListRepository.delete(item);
        auditService.log(capAudit("TICKET_MODULE_DELETED: " + name), actor, "SUCCESS");
    }

    private String validateModuleText(String raw) {
        if (raw == null || raw.isBlank()) {
            throw new TicketApiException(HttpStatus.BAD_REQUEST, "INVALID_MODULE_TEXT",
                    "Module name is required.");
        }
        String trimmed = raw.trim();
        if (trimmed.length() > MAX_MODULE_LENGTH) {
            throw new TicketApiException(HttpStatus.BAD_REQUEST, "INVALID_MODULE_TEXT",
                    "Module name must not exceed " + MAX_MODULE_LENGTH + " characters.");
        }
        return trimmed;
    }

    private ModuleListItemResponse toResponse(ModuleListItem item) {
        return new ModuleListItemResponse(
                item.getModulelistId(),
                item.getModuleText(),
                item.isActive(),
                item.getCreatedBy(),
                item.getCreatedAt()
        );
    }

    private String capAudit(String text) {
        return text.length() <= 255 ? text : text.substring(0, 255);
    }
}
