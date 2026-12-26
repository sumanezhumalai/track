package com.something.support.ticketing.controller;

import com.something.support.ticketing.dto.*;
import com.something.support.ticketing.enums.TicketPriority;
import com.something.support.ticketing.enums.TicketStatus;
import com.something.support.ticketing.service.TicketApiException;
import com.something.support.ticketing.service.TicketService;
import lombok.RequiredArgsConstructor;
import org.springframework.format.annotation.DateTimeFormat;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.Authentication;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.multipart.MultipartFile;
import tools.jackson.databind.JsonNode;

import java.time.LocalDate;
import java.util.List;

@RestController
@RequestMapping("/api/tickets")
@RequiredArgsConstructor
public class TicketController {

    private final TicketService ticketService;

    @GetMapping("/options")
    public TicketOptionsResponse getOptions() {
        return ticketService.getOptions();
    }

    @GetMapping("/versions")
    public List<TicketVersionOptionResponse> getVersions(@RequestParam Long projectId) {
        return ticketService.getVersionsForProject(projectId);
    }

    @GetMapping("/counts")
    public TicketCountsResponse getCounts(Authentication auth) {
        return ticketService.getCounts(auth.getName());
    }

    @PostMapping(consumes = MediaType.MULTIPART_FORM_DATA_VALUE)
    public ResponseEntity<TicketResponse> createTicket(
            @RequestParam(required = false) Long projectId,
            @RequestParam(required = false) Long modulelistId,
            @RequestParam(required = false) String priority,
            @RequestParam(required = false) String subject,
            @RequestParam(required = false) String description,
            @RequestParam(required = false) String assignedTo,
            @RequestParam(required = false) Long versionId,
            @RequestParam(required = false) @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate dueDate,
            @RequestParam(value = "files", required = false) List<MultipartFile> files,
            @RequestParam(value = "attachments", required = false) List<MultipartFile> attachments,
            Authentication auth
    ) {
        List<MultipartFile> combined = (files != null && !files.isEmpty()) ? files : attachments;
        TicketResponse created = ticketService.createTicket(
                projectId,
                modulelistId,
                priority,
                subject,
                description,
                assignedTo,
                versionId,
                dueDate,
                combined,
                auth.getName()
        );
        return ResponseEntity.status(HttpStatus.CREATED).body(created);
    }

    @GetMapping("/created")
    public TicketListResponse listCreated(
            @RequestParam(required = false) String status,
            @RequestParam(required = false) String priority,
            @RequestParam(required = false) Long projectId,
            @RequestParam(required = false) Long modulelistId,
            @RequestParam(required = false) Long versionId,
            @RequestParam(required = false) String versionLabel,
            @RequestParam(required = false) String assignee,
            @RequestParam(required = false) String creator,
            @RequestParam(required = false) String search,
            @RequestParam(required = false) @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate dueFrom,
            @RequestParam(required = false) @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate dueTo,
            @RequestParam(required = false) @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate createdFrom,
            @RequestParam(required = false) @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate createdTo,
            @RequestParam(required = false) @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate updatedFrom,
            @RequestParam(required = false) @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate updatedTo,
            @RequestParam(defaultValue = "0") int page,
            @RequestParam(defaultValue = "20") int size,
            Authentication auth
    ) {
        TicketService.TicketFilterCriteria criteria = new TicketService.TicketFilterCriteria(
                parseOptionalStatus(status),
                parseOptionalPriority(priority),
                projectId,
                modulelistId,
                versionId,
                versionLabel,
                assignee,
                creator,
                search,
                dueFrom,
                dueTo,
                createdFrom,
                createdTo,
                updatedFrom,
                updatedTo,
                page,
                size
        );
        return ticketService.listCreatedByUser(auth.getName(), criteria);
    }

    @GetMapping("/assigned")
    public TicketListResponse listAssigned(
            @RequestParam(required = false) String status,
            @RequestParam(required = false) String priority,
            @RequestParam(required = false) Long projectId,
            @RequestParam(required = false) Long modulelistId,
            @RequestParam(required = false) Long versionId,
            @RequestParam(required = false) String versionLabel,
            @RequestParam(required = false) String assignee,
            @RequestParam(required = false) String creator,
            @RequestParam(required = false) String search,
            @RequestParam(required = false) @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate dueFrom,
            @RequestParam(required = false) @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate dueTo,
            @RequestParam(required = false) @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate createdFrom,
            @RequestParam(required = false) @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate createdTo,
            @RequestParam(required = false) @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate updatedFrom,
            @RequestParam(required = false) @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate updatedTo,
            @RequestParam(defaultValue = "0") int page,
            @RequestParam(defaultValue = "20") int size,
            Authentication auth
    ) {
        TicketService.TicketFilterCriteria criteria = new TicketService.TicketFilterCriteria(
                parseOptionalStatus(status),
                parseOptionalPriority(priority),
                projectId,
                modulelistId,
                versionId,
                versionLabel,
                assignee,
                creator,
                search,
                dueFrom,
                dueTo,
                createdFrom,
                createdTo,
                updatedFrom,
                updatedTo,
                page,
                size
        );
        return ticketService.listAssignedToUser(auth.getName(), criteria);
    }

    @GetMapping("/{id}")
    public TicketResponse getDetail(@PathVariable Long id, Authentication auth) {
        return ticketService.getTicketDetail(id, auth.getName());
    }

    @PatchMapping("/{id}")
    public TicketResponse updateWorkFields(
            @PathVariable Long id,
            @RequestBody(required = false) JsonNode body,
            Authentication auth
    ) {
        if (body == null || !body.isObject()) {
            throw new TicketApiException(HttpStatus.BAD_REQUEST, "INVALID_REQUEST",
                    "Request body must be a JSON object.");
        }
        TicketUpdateRequest req = parseUpdateRequest(body);
        return ticketService.updateWorkFields(id, req, auth.getName());
    }

    @PatchMapping("/{id}/assignee")
    public TicketResponse reassignTicket(
            @PathVariable Long id,
            @RequestBody TicketReassignmentRequest req,
            Authentication auth
    ) {
        return ticketService.reassignTicket(id, req, auth.getName(), isAdmin(auth));
    }

    @PatchMapping("/{id}/due-date")
    public TicketResponse updateDueDate(
            @PathVariable Long id,
            @RequestBody TicketDueDateRequest req,
            Authentication auth
    ) {
        return ticketService.updateDueDate(id, req, auth.getName(), isAdmin(auth));
    }

    @PostMapping("/{id}/resolve")
    public TicketResponse resolveTicket(
            @PathVariable Long id,
            @RequestBody(required = false) JsonNode body,
            Authentication auth
    ) {
        String comment = null;
        if (body != null && body.isObject()) {
            if (body.hasNonNull("comment")) {
                comment = body.get("comment").asText();
            } else if (body.hasNonNull("reason")) {
                comment = body.get("reason").asText();
            }
        }
        return ticketService.resolveTicket(id, comment, auth.getName());
    }

    @PostMapping("/{id}/confirm")
    public TicketResponse confirmResolution(
            @PathVariable Long id,
            @RequestBody TicketResolutionRequest req,
            Authentication auth
    ) {
        return ticketService.confirmResolution(id, req, auth.getName());
    }

    @PostMapping("/{id}/reopen")
    public TicketResponse adminReopen(
            @PathVariable Long id,
            @RequestBody(required = false) TicketReopenRequest req,
            Authentication auth
    ) {
        return ticketService.adminReopenClosedTicket(id, req, auth.getName(), isAdmin(auth));
    }

    @GetMapping("/{id}/history")
    public List<TicketHistoryResponse> getHistory(@PathVariable Long id, Authentication auth) {
        return ticketService.getTicketHistory(id, auth.getName());
    }

    private TicketUpdateRequest parseUpdateRequest(JsonNode body) {
        boolean statusProvided = body.has("status");
        TicketStatus status = null;
        if (statusProvided && !body.get("status").isNull()) {
            if (!body.get("status").isTextual()) {
                throw new TicketApiException(HttpStatus.BAD_REQUEST, "INVALID_STATUS", "Status must be a string.");
            }
            status = TicketStatus.fromValue(body.get("status").asText());
        }

        boolean dbChangedProvided = body.has("dbChanged");
        Boolean dbChanged = null;
        if (dbChangedProvided && !body.get("dbChanged").isNull()) {
            if (!body.get("dbChanged").isBoolean()) {
                throw new TicketApiException(HttpStatus.BAD_REQUEST, "INVALID_DB_CHANGED", "dbChanged must be a boolean.");
            }
            dbChanged = body.get("dbChanged").asBoolean();
        }

        boolean remarksProvided = body.has("remarks");
        String remarks = null;
        if (remarksProvided && !body.get("remarks").isNull()) {
            if (!body.get("remarks").isTextual()) {
                throw new TicketApiException(HttpStatus.BAD_REQUEST, "INVALID_REMARKS", "remarks must be a string.");
            }
            remarks = body.get("remarks").asText();
        }

        boolean versionIdProvided = body.has("versionId");
        Long versionId = null;
        if (versionIdProvided && !body.get("versionId").isNull()) {
            if (!body.get("versionId").isIntegralNumber()) {
                throw new TicketApiException(HttpStatus.BAD_REQUEST, "INVALID_VERSION", "versionId must be a number or null.");
            }
            versionId = body.get("versionId").asLong();
        }

        String reason = null;
        if (body.hasNonNull("reason")) {
            if (!body.get("reason").isTextual()) {
                throw new TicketApiException(HttpStatus.BAD_REQUEST, "INVALID_REQUEST", "reason must be a string.");
            }
            reason = body.get("reason").asText();
        }

        return new TicketUpdateRequest(
                statusProvided, status,
                dbChangedProvided, dbChanged,
                remarksProvided, remarks,
                versionIdProvided, versionId,
                reason
        );
    }

    private TicketStatus parseOptionalStatus(String raw) {
        if (raw == null || raw.isBlank()) {
            return null;
        }
        return TicketStatus.fromValue(raw);
    }

    private TicketPriority parseOptionalPriority(String raw) {
        if (raw == null || raw.isBlank()) {
            return null;
        }
        return TicketPriority.fromValue(raw);
    }

    private boolean isAdmin(Authentication auth) {
        return auth != null && auth.getAuthorities().stream()
                .anyMatch(a -> a.getAuthority().equals("ROLE_ADMIN"));
    }
}
