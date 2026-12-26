package com.something.support.ticketing.service;

import com.something.support.core.audit.AuditService;
import com.something.support.ticketing.dto.*;
import com.something.support.ticketing.entity.ModuleListItem;
import com.something.support.ticketing.entity.Ticket;
import com.something.support.ticketing.entity.TicketAttachment;
import com.something.support.ticketing.enums.TicketPriority;
import com.something.support.ticketing.enums.TicketStatus;
import com.something.support.ticketing.repository.ModuleListRepository;
import com.something.support.ticketing.repository.TicketAttachmentRepository;
import com.something.support.ticketing.repository.TicketRepository;
import jakarta.persistence.criteria.Predicate;
import lombok.RequiredArgsConstructor;
import org.springframework.core.io.Resource;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.PageRequest;
import org.springframework.data.domain.Pageable;
import org.springframework.data.domain.Sort;
import org.springframework.data.jpa.domain.Specification;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.transaction.support.TransactionTemplate;
import org.springframework.web.multipart.MultipartFile;

import java.time.LocalDate;
import java.time.LocalDateTime;
import java.util.*;
import java.util.stream.Collectors;

@Service
@RequiredArgsConstructor
public class TicketService {

    private static final int MAX_SUBJECT_LENGTH = 255;
    private static final int DEFAULT_PAGE_SIZE = 20;
    private static final int MAX_PAGE_SIZE = 100;

    private final TicketRepository ticketRepository;
    private final ModuleListRepository moduleListRepository;
    private final TicketAttachmentRepository attachmentRepository;
    private final TicketReferenceLookupService referenceLookupService;
    private final TicketHistoryService historyService;
    private final TicketStorageService storageService;
    private final TicketNotificationService notificationService;
    private final AuditService auditService;
    private final TransactionTemplate transactionTemplate;

    public record TicketFilterCriteria(
            TicketStatus status,
            TicketPriority priority,
            Long projectId,
            Long modulelistId,
            Long versionId,
            String versionLabel,
            String assignee,
            String creator,
            String search,
            LocalDate dueFrom,
            LocalDate dueTo,
            LocalDate createdFrom,
            LocalDate createdTo,
            LocalDate updatedFrom,
            LocalDate updatedTo,
            int page,
            int size
    ) {
    }

    public record DownloadableAttachment(
            TicketAttachment metadata,
            Resource resource,
            boolean inlinePreview
    ) {
    }

    // ── Options & Counts ─────────────────────────────────────────────────────

    public TicketOptionsResponse getOptions() {
        List<TicketOptionsResponse.ProductOption> products = referenceLookupService.findAllActiveProducts();
        List<ModuleListItemResponse> modules = moduleListRepository.findAllActiveSorted().stream()
                .map(m -> new ModuleListItemResponse(
                        m.getModulelistId(), m.getModuleText(), m.isActive(), m.getCreatedBy(), m.getCreatedAt()))
                .toList();
        List<TicketOptionsResponse.DeveloperOption> developers = referenceLookupService.findAllDevelopers();
        return new TicketOptionsResponse(products, modules, developers);
    }

    public List<TicketVersionOptionResponse> getVersionsForProject(Long projectId) {
        if (projectId == null || !referenceLookupService.projectExists(projectId)) {
            throw new TicketApiException(HttpStatus.NOT_FOUND, "PROJECT_NOT_FOUND",
                    "Project not found: " + projectId);
        }
        return referenceLookupService.findActiveVersionsByProjectId(projectId);
    }

    public TicketCountsResponse getCounts(String username) {
        return new TicketCountsResponse(
                ticketRepository.countByCreatedBy(username),
                ticketRepository.countByAssignedTo(username)
        );
    }

    // ── Ticket Creation (DB + compensating filesystem cleanup) ───────────────

    public TicketResponse createTicket(
            Long projectId,
            Long modulelistId,
            String priorityRaw,
            String subjectRaw,
            String descriptionRaw,
            String assignedToRaw,
            Long versionId,
            LocalDate dueDate,
            List<MultipartFile> files,
            String creator
    ) {
        if (projectId == null) {
            throw new TicketApiException(HttpStatus.BAD_REQUEST, "INVALID_REQUEST", "Product (projectId) is required.");
        }
        if (modulelistId == null) {
            throw new TicketApiException(HttpStatus.BAD_REQUEST, "INVALID_REQUEST", "Module (modulelistId) is required.");
        }
        TicketPriority priority = parsePriority(priorityRaw);
        String subject = validateSubject(subjectRaw);
        String description = validateDescription(descriptionRaw);
        String assignedTo = validateRequiredTrimmed(assignedToRaw, "assignedTo", 100);

        LocalDate today = LocalDate.now();
        if (dueDate != null && dueDate.isBefore(today)) {
            throw new TicketApiException(HttpStatus.BAD_REQUEST, "INVALID_DUE_DATE",
                    "Due date cannot be earlier than the ticket creation date.");
        }

        TicketOptionsResponse.ProductOption product = referenceLookupService.findActiveProductById(projectId)
                .orElseThrow(() -> new TicketApiException(HttpStatus.NOT_FOUND, "PROJECT_NOT_FOUND",
                        "Active project not found: " + projectId));

        ModuleListItem module = moduleListRepository.findById(modulelistId)
                .filter(ModuleListItem::isActive)
                .orElseThrow(() -> new TicketApiException(HttpStatus.NOT_FOUND, "MODULE_NOT_FOUND",
                        "Active module not found: " + modulelistId));

        referenceLookupService.findDeveloperByName(assignedTo)
                .orElseThrow(() -> new TicketApiException(HttpStatus.BAD_REQUEST, "INVALID_ASSIGNEE",
                        "Assigned developer does not exist: " + assignedTo));

        final String versionLabelSnapshot;
        if (versionId != null) {
            TicketVersionOptionResponse version = referenceLookupService
                    .findActiveVersionByIdAndProjectId(versionId, projectId)
                    .orElseThrow(() -> new TicketApiException(HttpStatus.BAD_REQUEST, "INVALID_VERSION",
                            "Version does not exist, is inactive, or does not belong to the selected project."));
            versionLabelSnapshot = version.label();
        } else {
            versionLabelSnapshot = null;
        }

        // Validate all uploaded files before writing anything to disk.
        List<TicketStorageService.ValidatedUpload> validatedUploads = new ArrayList<>();
        if (files != null) {
            for (MultipartFile file : files) {
                validatedUploads.add(storageService.validate(file));
            }
        }

        List<TicketStorageService.StoredFile> storedFiles = storageService.storeAll(validatedUploads);
        try {
            return transactionTemplate.execute(status -> {
                LocalDateTime now = LocalDateTime.now();
                Ticket ticket = ticketRepository.save(Ticket.builder()
                        .projectId(product.projectId())
                        .productName(product.projectName())
                        .modulelistId(module.getModulelistId())
                        .moduleText(module.getModuleText())
                        .versionId(versionId)
                        .versionLabel(versionLabelSnapshot)
                        .priority(priority)
                        .subject(subject)
                        .description(description)
                        // Server-enforced creation defaults
                        .status(TicketStatus.OPEN)
                        .createdBy(creator)
                        .assignedTo(assignedTo)
                        .dbChanged(false)
                        .remarks(null)
                        .dueDate(dueDate)
                        .createdAt(now)
                        .updatedAt(now)
                        .build());

                List<TicketAttachment> savedAttachments = new ArrayList<>();
                for (TicketStorageService.StoredFile sf : storedFiles) {
                    savedAttachments.add(attachmentRepository.save(TicketAttachment.builder()
                            .ticketId(ticket.getTicketId())
                            .originalFilename(sf.originalFilename())
                            .storedFilename(sf.storedFilename())
                            .contentType(sf.contentType())
                            .fileSize(sf.fileSize())
                            .uploadedBy(creator)
                            .uploadedAt(now)
                            .build()));
                }

                historyService.record(
                        ticket.getTicketId(),
                        creator,
                        "TICKET_CREATED",
                        null,
                        null,
                        "Open",
                        "Assigned to " + assignedTo,
                        now
                );

                auditService.log(
                        capAudit("TICKET_CREATED: #" + ticket.getTicketId() + " -> " + assignedTo),
                        creator,
                        "SUCCESS"
                );

                return toSingleResponse(ticket, savedAttachments);
            });
        } catch (RuntimeException ex) {
            storageService.deleteAll(storedFiles.stream()
                    .map(TicketStorageService.StoredFile::storedFilename)
                    .toList());
            throw ex;
        }
    }

    // ── Listing (server-side SQL/JPQL filtering & pagination) ────────────────

    @Transactional(readOnly = true)
    public TicketListResponse listCreatedByUser(String username, TicketFilterCriteria criteria) {
        return listWithFixedScope(username, "createdBy", criteria);
    }

    @Transactional(readOnly = true)
    public TicketListResponse listAssignedToUser(String username, TicketFilterCriteria criteria) {
        return listWithFixedScope(username, "assignedTo", criteria);
    }

    private TicketListResponse listWithFixedScope(String username, String scopeField, TicketFilterCriteria criteria) {
        validateDateRange(criteria.dueFrom(), criteria.dueTo(), "due");
        validateDateRange(criteria.createdFrom(), criteria.createdTo(), "created");
        validateDateRange(criteria.updatedFrom(), criteria.updatedTo(), "updated");

        int page = Math.max(criteria.page(), 0);
        int size = criteria.size() <= 0 ? DEFAULT_PAGE_SIZE : Math.min(criteria.size(), MAX_PAGE_SIZE);
        Pageable pageable = PageRequest.of(page, size, Sort.by(Sort.Order.desc("createdAt"), Sort.Order.desc("ticketId")));

        Specification<Ticket> spec = buildSpecification(username, scopeField, criteria);
        Page<Ticket> result = ticketRepository.findAll(spec, pageable);

        List<TicketResponse> items = toResponsesBatch(result.getContent());
        return new TicketListResponse(
                items,
                result.getTotalElements(),
                ticketRepository.countByCreatedBy(username),
                ticketRepository.countByAssignedTo(username),
                result.getNumber(),
                result.getSize(),
                result.getTotalPages()
        );
    }

    private Specification<Ticket> buildSpecification(String username, String scopeField, TicketFilterCriteria c) {
        return (root, query, cb) -> {
            List<Predicate> predicates = new ArrayList<>();
            predicates.add(cb.equal(root.get(scopeField), username));

            if (c.status() != null) {
                predicates.add(cb.equal(root.get("status"), c.status()));
            }
            if (c.priority() != null) {
                predicates.add(cb.equal(root.get("priority"), c.priority()));
            }
            if (c.projectId() != null) {
                predicates.add(cb.equal(root.get("projectId"), c.projectId()));
            }
            if (c.modulelistId() != null) {
                predicates.add(cb.equal(root.get("modulelistId"), c.modulelistId()));
            }
            if (c.versionId() != null) {
                predicates.add(cb.equal(root.get("versionId"), c.versionId()));
            }
            if (c.versionLabel() != null && !c.versionLabel().isBlank()) {
                String pattern = "%" + c.versionLabel().trim().toLowerCase(Locale.ROOT) + "%";
                predicates.add(cb.like(cb.lower(root.get("versionLabel")), pattern));
            }
            if (c.assignee() != null && !c.assignee().isBlank()) {
                predicates.add(cb.equal(root.get("assignedTo"), c.assignee().trim()));
            }
            if (c.creator() != null && !c.creator().isBlank()) {
                predicates.add(cb.equal(root.get("createdBy"), c.creator().trim()));
            }
            if (c.search() != null && !c.search().isBlank()) {
                String pattern = "%" + c.search().trim().toLowerCase(Locale.ROOT) + "%";
                predicates.add(cb.or(
                        cb.like(cb.lower(root.get("subject")), pattern),
                        cb.like(cb.lower(root.get("description")), pattern),
                        cb.like(cb.lower(root.get("productName")), pattern),
                        cb.like(cb.lower(root.get("moduleText")), pattern),
                        cb.like(cb.lower(cb.coalesce(root.get("remarks"), "")), pattern)
                ));
            }
            if (c.dueFrom() != null) {
                predicates.add(cb.greaterThanOrEqualTo(root.get("dueDate"), c.dueFrom()));
            }
            if (c.dueTo() != null) {
                predicates.add(cb.lessThanOrEqualTo(root.get("dueDate"), c.dueTo()));
            }
            // Inclusive calendar day using half-open timestamp bounds: >= from 00:00 and < (to + 1) 00:00
            if (c.createdFrom() != null) {
                predicates.add(cb.greaterThanOrEqualTo(root.get("createdAt"), c.createdFrom().atStartOfDay()));
            }
            if (c.createdTo() != null) {
                predicates.add(cb.lessThan(root.get("createdAt"), c.createdTo().plusDays(1).atStartOfDay()));
            }
            if (c.updatedFrom() != null) {
                predicates.add(cb.greaterThanOrEqualTo(root.get("updatedAt"), c.updatedFrom().atStartOfDay()));
            }
            if (c.updatedTo() != null) {
                predicates.add(cb.lessThan(root.get("updatedAt"), c.updatedTo().plusDays(1).atStartOfDay()));
            }
            return cb.and(predicates.toArray(Predicate[]::new));
        };
    }

    // ── Detail & History ─────────────────────────────────────────────────────

    @Transactional(readOnly = true)
    public TicketResponse getTicketDetail(Long ticketId, String username) {
        Ticket ticket = getTicketOrThrow(ticketId);
        assertCreatorOrAssignee(ticket, username);
        List<TicketAttachment> attachments = attachmentRepository.findAllByTicketIdOrderByUploadedAtAscAttachmentIdAsc(ticketId);
        return toSingleResponse(ticket, attachments);
    }

    @Transactional(readOnly = true)
    public List<TicketHistoryResponse> getTicketHistory(Long ticketId, String username) {
        Ticket ticket = getTicketOrThrow(ticketId);
        assertCreatorOrAssignee(ticket, username);
        return historyService.getHistoryForTicket(ticketId);
    }

    // ── Assignee Work Update ─────────────────────────────────────────────────

    @Transactional
    public TicketResponse updateWorkFields(Long ticketId, TicketUpdateRequest req, String actor) {
        Ticket ticket = getTicketOrThrow(ticketId);
        // Strict assignee-only rule: creator and non-assigned Admin receive 403.
        if (!ticket.getAssignedTo().equals(actor)) {
            throw new TicketApiException(HttpStatus.FORBIDDEN, "FORBIDDEN",
                    "Only the current assignee can update ticket work fields.");
        }
        if (ticket.getStatus() == TicketStatus.CLOSED) {
            throw new TicketApiException(HttpStatus.CONFLICT, "TICKET_CLOSED",
                    "Closed tickets cannot be modified unless reopened by an Admin.");
        }

        LocalDateTime now = LocalDateTime.now();
        String comment = blankToNull(req.reason());
        List<String> changedFields = new ArrayList<>();

        if (req.statusProvided()) {
            if (req.status() == null) {
                throw new TicketApiException(HttpStatus.BAD_REQUEST, "INVALID_STATUS",
                        "Status cannot be null.");
            }
            TicketStatus current = ticket.getStatus();
            TicketStatus target = req.status();
            if (current != target) {
                if (!current.canAssigneeTransitionTo(target)) {
                    throw new TicketApiException(HttpStatus.CONFLICT, "INVALID_STATUS_TRANSITION",
                            "Transition from '" + current.getValue() + "' to '" + target.getValue()
                                    + "' is not allowed for the current assignee.");
                }
                ticket.setStatus(target);
                historyService.record(ticketId, actor, "STATUS_CHANGED", "status",
                        current.getValue(), target.getValue(), comment, now);
                changedFields.add("status");
            }
        }

        if (req.dbChangedProvided()) {
            if (req.dbChanged() == null) {
                throw new TicketApiException(HttpStatus.BAD_REQUEST, "INVALID_DB_CHANGED",
                        "dbChanged cannot be null.");
            }
            boolean oldVal = ticket.isDbChanged();
            boolean newVal = req.dbChanged();
            if (oldVal != newVal) {
                ticket.setDbChanged(newVal);
                historyService.record(ticketId, actor, "DB_CHANGED_UPDATED", "db_changed",
                        String.valueOf(oldVal), String.valueOf(newVal), comment, now);
                changedFields.add("db_changed");
            }
        }

        if (req.remarksProvided()) {
            String oldVal = ticket.getRemarks();
            String newVal = blankToNull(req.remarks());
            if (!Objects.equals(oldVal, newVal)) {
                ticket.setRemarks(newVal);
                historyService.record(ticketId, actor, "REMARKS_UPDATED", "remarks",
                        oldVal, newVal, comment, now);
                changedFields.add("remarks");
            }
        }

        if (req.versionIdProvided()) {
            Long oldVersionId = ticket.getVersionId();
            String oldVersionLabel = ticket.getVersionLabel();
            Long newVersionId = req.versionId();
            if (newVersionId == null) {
                if (oldVersionId != null || oldVersionLabel != null) {
                    ticket.setVersionId(null);
                    ticket.setVersionLabel(null);
                    historyService.record(ticketId, actor, "VERSION_UPDATED", "version",
                            oldVersionLabel, null, comment, now);
                    changedFields.add("version");
                }
            } else {
                if (ticket.getProjectId() == null) {
                    throw new TicketApiException(HttpStatus.CONFLICT, "PROJECT_DELETED",
                            "Cannot set version because the linked project no longer exists.");
                }
                TicketVersionOptionResponse version = referenceLookupService
                        .findActiveVersionByIdAndProjectId(newVersionId, ticket.getProjectId())
                        .orElseThrow(() -> new TicketApiException(HttpStatus.BAD_REQUEST, "INVALID_VERSION",
                                "Version does not exist, is inactive, or does not belong to the ticket's project."));
                if (!Objects.equals(oldVersionId, newVersionId)) {
                    ticket.setVersionId(version.versionId());
                    ticket.setVersionLabel(version.label());
                    historyService.record(ticketId, actor, "VERSION_UPDATED", "version",
                            oldVersionLabel, version.label(), comment, now);
                    changedFields.add("version");
                }
            }
        }

        if (!changedFields.isEmpty()) {
            ticket.setUpdatedAt(now);
            ticketRepository.save(ticket);
            auditService.log(
                    capAudit("TICKET_UPDATED: #" + ticketId + " [" + String.join(",", changedFields) + "]"),
                    actor,
                    "SUCCESS"
            );
            notificationService.notifyTicketUpdated(ticketId, ticket.getCreatedBy(), actor, changedFields);
        }

        List<TicketAttachment> attachments = attachmentRepository.findAllByTicketIdOrderByUploadedAtAscAttachmentIdAsc(ticketId);
        return toSingleResponse(ticket, attachments);
    }

    // ── Controlled Reassignment (Creator or Admin) ───────────────────────────

    @Transactional
    public TicketResponse reassignTicket(Long ticketId, TicketReassignmentRequest req, String actor, boolean isAdmin) {
        Ticket ticket = getTicketOrThrow(ticketId);
        boolean isCreator = ticket.getCreatedBy().equals(actor);
        if (!isCreator && !isAdmin) {
            throw new TicketApiException(HttpStatus.FORBIDDEN, "FORBIDDEN",
                    "Only the ticket creator or an Admin can reassign a ticket.");
        }
        if (ticket.getStatus() == TicketStatus.CLOSED) {
            throw new TicketApiException(HttpStatus.CONFLICT, "TICKET_CLOSED",
                    "Closed tickets cannot be reassigned unless reopened by an Admin.");
        }
        if (req == null) {
            throw new TicketApiException(HttpStatus.BAD_REQUEST, "INVALID_REQUEST", "Request body is required.");
        }

        String newAssignee = validateRequiredTrimmed(req.assignedTo(), "assignedTo", 100);
        String reason = blankToNull(req.reason());
        if (isAdmin && !isCreator && reason == null) {
            throw new TicketApiException(HttpStatus.BAD_REQUEST, "REASON_REQUIRED",
                    "Admin reassignment requires a non-blank reason.");
        }

        referenceLookupService.findDeveloperByName(newAssignee)
                .orElseThrow(() -> new TicketApiException(HttpStatus.BAD_REQUEST, "INVALID_ASSIGNEE",
                        "Assigned developer does not exist: " + newAssignee));

        String previousAssignee = ticket.getAssignedTo();
        if (previousAssignee.equals(newAssignee)) {
            throw new TicketApiException(HttpStatus.CONFLICT, "NO_OP_REASSIGNMENT",
                    "Ticket is already assigned to " + newAssignee + ".");
        }

        LocalDateTime now = LocalDateTime.now();
        ticket.setAssignedTo(newAssignee);
        ticket.setUpdatedAt(now);
        ticketRepository.save(ticket);

        historyService.record(ticketId, actor, "ASSIGNEE_CHANGED", "assigned_to",
                previousAssignee, newAssignee, reason, now);
        auditService.log(
                capAudit("TICKET_REASSIGNED: #" + ticketId + " " + previousAssignee + " -> " + newAssignee),
                actor,
                "SUCCESS"
        );
        notificationService.notifyTicketReassigned(ticketId, ticket.getCreatedBy(), previousAssignee, newAssignee, actor);

        List<TicketAttachment> attachments = attachmentRepository.findAllByTicketIdOrderByUploadedAtAscAttachmentIdAsc(ticketId);
        return toSingleResponse(ticket, attachments);
    }

    // ── Due Date Update (Creator or Admin) ───────────────────────────────────

    @Transactional
    public TicketResponse updateDueDate(Long ticketId, TicketDueDateRequest req, String actor, boolean isAdmin) {
        Ticket ticket = getTicketOrThrow(ticketId);
        if (!ticket.getCreatedBy().equals(actor) && !isAdmin) {
            throw new TicketApiException(HttpStatus.FORBIDDEN, "FORBIDDEN",
                    "Only the ticket creator or an Admin can update the due date.");
        }
        if (ticket.getStatus() == TicketStatus.CLOSED) {
            throw new TicketApiException(HttpStatus.CONFLICT, "TICKET_CLOSED",
                    "Closed tickets cannot be modified unless reopened by an Admin.");
        }
        if (req == null) {
            throw new TicketApiException(HttpStatus.BAD_REQUEST, "INVALID_REQUEST", "Request body is required.");
        }

        LocalDate newDueDate = req.dueDate();
        if (newDueDate != null && newDueDate.isBefore(ticket.getCreatedAt().toLocalDate())) {
            throw new TicketApiException(HttpStatus.BAD_REQUEST, "INVALID_DUE_DATE",
                    "Due date cannot be earlier than the ticket creation date.");
        }

        LocalDate oldDueDate = ticket.getDueDate();
        String reason = blankToNull(req.reason());
        if (!Objects.equals(oldDueDate, newDueDate)) {
            LocalDateTime now = LocalDateTime.now();
            ticket.setDueDate(newDueDate);
            ticket.setUpdatedAt(now);
            ticketRepository.save(ticket);

            historyService.record(
                    ticketId,
                    actor,
                    "DUE_DATE_CHANGED",
                    "due_date",
                    oldDueDate != null ? oldDueDate.toString() : null,
                    newDueDate != null ? newDueDate.toString() : null,
                    reason,
                    now
            );
            auditService.log(
                    capAudit("TICKET_DUE_DATE_UPDATED: #" + ticketId + " -> " + (newDueDate != null ? newDueDate : "cleared")),
                    actor,
                    "SUCCESS"
            );
        }

        List<TicketAttachment> attachments = attachmentRepository.findAllByTicketIdOrderByUploadedAtAscAttachmentIdAsc(ticketId);
        return toSingleResponse(ticket, attachments);
    }

    // ── Resolution, Confirmation & Admin Reopen ──────────────────────────────

    @Transactional
    public TicketResponse resolveTicket(Long ticketId, String commentRaw, String actor) {
        Ticket ticket = getTicketOrThrow(ticketId);
        if (!ticket.getAssignedTo().equals(actor)) {
            throw new TicketApiException(HttpStatus.FORBIDDEN, "FORBIDDEN",
                    "Only the current assignee can resolve a ticket.");
        }
        TicketStatus current = ticket.getStatus();
        if (!current.canAssigneeTransitionTo(TicketStatus.RESOLVED)) {
            throw new TicketApiException(HttpStatus.CONFLICT, "INVALID_STATUS_TRANSITION",
                    "Cannot resolve ticket from status '" + current.getValue() + "'.");
        }

        LocalDateTime now = LocalDateTime.now();
        String comment = blankToNull(commentRaw);
        ticket.setStatus(TicketStatus.RESOLVED);
        ticket.setUpdatedAt(now);
        ticketRepository.save(ticket);

        historyService.record(ticketId, actor, "TICKET_RESOLVED", "status",
                current.getValue(), TicketStatus.RESOLVED.getValue(), comment, now);
        auditService.log(capAudit("TICKET_RESOLVED: #" + ticketId), actor, "SUCCESS");
        notificationService.notifyTicketStatusEvent(ticketId, ticket.getCreatedBy(), ticket.getAssignedTo(), actor, "TICKET_RESOLVED");

        List<TicketAttachment> attachments = attachmentRepository.findAllByTicketIdOrderByUploadedAtAscAttachmentIdAsc(ticketId);
        return toSingleResponse(ticket, attachments);
    }

    @Transactional
    public TicketResponse confirmResolution(Long ticketId, TicketResolutionRequest req, String actor) {
        Ticket ticket = getTicketOrThrow(ticketId);
        if (!ticket.getCreatedBy().equals(actor)) {
            throw new TicketApiException(HttpStatus.FORBIDDEN, "FORBIDDEN",
                    "Only the ticket creator can confirm or reject a resolved ticket.");
        }
        if (ticket.getStatus() != TicketStatus.RESOLVED) {
            throw new TicketApiException(HttpStatus.CONFLICT, "INVALID_STATUS_TRANSITION",
                    "Only tickets in 'Resolved' status can be confirmed or rejected.");
        }
        if (req == null || req.decision() == null || req.decision().isBlank()) {
            throw new TicketApiException(HttpStatus.BAD_REQUEST, "INVALID_DECISION",
                    "Decision is required ('accept' or 'reject').");
        }

        String normalized = req.decision().trim().toLowerCase(Locale.ROOT);
        TicketStatus target = switch (normalized) {
            case "accept", "accepted", "close", "closed" -> TicketStatus.CLOSED;
            case "reject", "rejected", "reopen", "reopened" -> TicketStatus.REOPENED;
            default -> throw new TicketApiException(HttpStatus.BAD_REQUEST, "INVALID_DECISION",
                    "Decision must be 'accept' (Close) or 'reject' (Reopen).");
        };

        LocalDateTime now = LocalDateTime.now();
        String comment = blankToNull(req.comment());
        ticket.setStatus(target);
        ticket.setUpdatedAt(now);
        ticketRepository.save(ticket);

        String eventType = (target == TicketStatus.CLOSED) ? "TICKET_CLOSED" : "TICKET_REOPENED";
        historyService.record(ticketId, actor, eventType, "status",
                TicketStatus.RESOLVED.getValue(), target.getValue(), comment, now);
        auditService.log(capAudit(eventType + ": #" + ticketId), actor, "SUCCESS");
        notificationService.notifyTicketStatusEvent(ticketId, ticket.getCreatedBy(), ticket.getAssignedTo(), actor, eventType);

        List<TicketAttachment> attachments = attachmentRepository.findAllByTicketIdOrderByUploadedAtAscAttachmentIdAsc(ticketId);
        return toSingleResponse(ticket, attachments);
    }

    @Transactional
    public TicketResponse adminReopenClosedTicket(Long ticketId, TicketReopenRequest req, String actor, boolean isAdmin) {
        if (!isAdmin) {
            throw new TicketApiException(HttpStatus.FORBIDDEN, "FORBIDDEN",
                    "Only an Admin can reopen a closed ticket.");
        }
        Ticket ticket = getTicketOrThrow(ticketId);
        if (ticket.getStatus() != TicketStatus.CLOSED) {
            throw new TicketApiException(HttpStatus.CONFLICT, "INVALID_STATUS_TRANSITION",
                    "Admin reopen endpoint is only valid for tickets in 'Closed' status.");
        }
        String reason = req != null ? blankToNull(req.reason()) : null;
        if (reason == null) {
            throw new TicketApiException(HttpStatus.BAD_REQUEST, "REASON_REQUIRED",
                    "Reopening a closed ticket requires a non-blank reason.");
        }

        LocalDateTime now = LocalDateTime.now();
        ticket.setStatus(TicketStatus.REOPENED);
        ticket.setUpdatedAt(now);
        ticketRepository.save(ticket);

        historyService.record(ticketId, actor, "TICKET_REOPENED", "status",
                TicketStatus.CLOSED.getValue(), TicketStatus.REOPENED.getValue(), reason, now);
        auditService.log(capAudit("TICKET_REOPENED_ADMIN: #" + ticketId), actor, "SUCCESS");
        notificationService.notifyTicketStatusEvent(ticketId, ticket.getCreatedBy(), ticket.getAssignedTo(), actor, "TICKET_REOPENED");

        List<TicketAttachment> attachments = attachmentRepository.findAllByTicketIdOrderByUploadedAtAscAttachmentIdAsc(ticketId);
        return toSingleResponse(ticket, attachments);
    }

    // ── Attachments ──────────────────────────────────────────────────────────

    public List<TicketAttachmentResponse> addAttachments(Long ticketId, List<MultipartFile> files, String actor) {
        Ticket ticket = getTicketOrThrow(ticketId);
        assertCreatorOrAssignee(ticket, actor);

        if (files == null || files.isEmpty()) {
            throw new TicketApiException(HttpStatus.BAD_REQUEST, "INVALID_ATTACHMENT",
                    "At least one attachment file is required.");
        }

        List<TicketStorageService.ValidatedUpload> validated = files.stream()
                .map(storageService::validate)
                .toList();

        List<TicketStorageService.StoredFile> storedFiles = storageService.storeAll(validated);
        try {
            return transactionTemplate.execute(status -> {
                LocalDateTime now = LocalDateTime.now();
                List<TicketAttachmentResponse> responses = new ArrayList<>();
                for (TicketStorageService.StoredFile sf : storedFiles) {
                    TicketAttachment saved = attachmentRepository.save(TicketAttachment.builder()
                            .ticketId(ticketId)
                            .originalFilename(sf.originalFilename())
                            .storedFilename(sf.storedFilename())
                            .contentType(sf.contentType())
                            .fileSize(sf.fileSize())
                            .uploadedBy(actor)
                            .uploadedAt(now)
                            .build());
                    historyService.record(ticketId, actor, "ATTACHMENT_ADDED", "attachment",
                            null, sf.originalFilename(), null, now);
                    responses.add(toAttachmentResponse(saved));
                }
                ticket.setUpdatedAt(now);
                ticketRepository.save(ticket);
                auditService.log(
                        capAudit("TICKET_ATTACHMENT_ADDED: #" + ticketId + " (" + storedFiles.size() + ")"),
                        actor,
                        "SUCCESS"
                );
                return responses;
            });
        } catch (RuntimeException ex) {
            storageService.deleteAll(storedFiles.stream()
                    .map(TicketStorageService.StoredFile::storedFilename)
                    .toList());
            throw ex;
        }
    }

    public DownloadableAttachment downloadAttachment(Long ticketId, Long attachmentId, boolean preview, String actor) {
        Ticket ticket = getTicketOrThrow(ticketId);
        assertCreatorOrAssignee(ticket, actor);

        TicketAttachment attachment = attachmentRepository.findByAttachmentIdAndTicketId(attachmentId, ticketId)
                .orElseThrow(() -> new TicketApiException(HttpStatus.NOT_FOUND, "ATTACHMENT_NOT_FOUND",
                        "Attachment not found."));

        try {
            Resource resource = storageService.loadAsResource(attachment);
            boolean inline = preview && TicketStorageService.isPreviewableContentType(attachment.getContentType());
            return new DownloadableAttachment(attachment, resource, inline);
        } catch (TicketApiException ex) {
            if ("ATTACHMENT_FILE_MISSING".equals(ex.getCode())) {
                auditService.log(
                        capAudit("ATTACHMENT_FILE_MISSING: ticket=#" + ticketId + " att=#" + attachmentId),
                        actor,
                        "ERROR"
                );
            }
            throw ex;
        }
    }

    @Transactional(readOnly = true)
    public TicketReconciliationReport reconcileAttachments() {
        return storageService.reconcile(attachmentRepository.findAll());
    }

    // ── Mapping & Live Master Name Resolution ────────────────────────────────

    private TicketResponse toSingleResponse(Ticket ticket, List<TicketAttachment> attachments) {
        return toResponsesBatch(List.of(ticket), attachments).get(0);
    }

    private List<TicketResponse> toResponsesBatch(List<Ticket> tickets) {
        if (tickets.isEmpty()) {
            return List.of();
        }
        List<Long> ticketIds = tickets.stream().map(Ticket::getTicketId).toList();
        List<TicketAttachment> attachments = attachmentRepository
                .findAllByTicketIdInOrderByUploadedAtAscAttachmentIdAsc(ticketIds);
        return toResponsesBatch(tickets, attachments);
    }

    private List<TicketResponse> toResponsesBatch(List<Ticket> tickets, List<TicketAttachment> allAttachments) {
        if (tickets.isEmpty()) {
            return List.of();
        }

        Map<Long, List<TicketAttachmentResponse>> attachmentsByTicket = allAttachments.stream()
                .collect(Collectors.groupingBy(
                        TicketAttachment::getTicketId,
                        Collectors.mapping(this::toAttachmentResponse, Collectors.toList())
                ));

        Set<Long> projectIds = tickets.stream().map(Ticket::getProjectId).filter(Objects::nonNull).collect(Collectors.toSet());
        Set<Long> versionIds = tickets.stream().map(Ticket::getVersionId).filter(Objects::nonNull).collect(Collectors.toSet());
        Set<Long> moduleIds = tickets.stream().map(Ticket::getModulelistId).filter(Objects::nonNull).collect(Collectors.toSet());

        Map<Long, String> liveProjects = referenceLookupService.findProjectNamesByIds(projectIds);
        Map<Long, String> liveVersions = referenceLookupService.findVersionLabelsByIds(versionIds);
        Map<Long, String> liveModules = moduleIds.isEmpty()
                ? Map.of()
                : moduleListRepository.findAllById(moduleIds).stream()
                        .collect(Collectors.toMap(ModuleListItem::getModulelistId, ModuleListItem::getModuleText));

        return tickets.stream().map(t -> new TicketResponse(
                t.getTicketId(),
                t.getProjectId(),
                t.getProjectId() != null ? liveProjects.getOrDefault(t.getProjectId(), t.getProductName()) : t.getProductName(),
                t.getModulelistId(),
                t.getModulelistId() != null ? liveModules.getOrDefault(t.getModulelistId(), t.getModuleText()) : t.getModuleText(),
                t.getVersionId(),
                t.getVersionId() != null ? liveVersions.getOrDefault(t.getVersionId(), t.getVersionLabel()) : t.getVersionLabel(),
                t.getPriority(),
                t.getSubject(),
                t.getDescription(),
                t.getStatus(),
                t.getCreatedBy(),
                t.getAssignedTo(),
                t.isDbChanged(),
                t.getRemarks(),
                t.getDueDate(),
                t.getCreatedAt(),
                t.getUpdatedAt(),
                attachmentsByTicket.getOrDefault(t.getTicketId(), List.of())
        )).toList();
    }

    private TicketAttachmentResponse toAttachmentResponse(TicketAttachment a) {
        return new TicketAttachmentResponse(
                a.getAttachmentId(),
                a.getTicketId(),
                a.getOriginalFilename(),
                a.getContentType(),
                a.getFileSize(),
                a.getUploadedBy(),
                a.getUploadedAt(),
                TicketStorageService.isPreviewableContentType(a.getContentType())
        );
    }

    // ── Guards & Validation Helpers ──────────────────────────────────────────

    private Ticket getTicketOrThrow(Long ticketId) {
        return ticketRepository.findById(ticketId)
                .orElseThrow(() -> new TicketApiException(HttpStatus.NOT_FOUND, "TICKET_NOT_FOUND",
                        "Ticket not found: " + ticketId));
    }

    private void assertCreatorOrAssignee(Ticket ticket, String username) {
        if (!ticket.getCreatedBy().equals(username) && !ticket.getAssignedTo().equals(username)) {
            throw new TicketApiException(HttpStatus.FORBIDDEN, "FORBIDDEN",
                    "You do not have access to this ticket.");
        }
    }

    private TicketPriority parsePriority(String raw) {
        try {
            return TicketPriority.fromValue(raw);
        } catch (IllegalArgumentException ex) {
            throw new TicketApiException(HttpStatus.BAD_REQUEST, "INVALID_PRIORITY", ex.getMessage());
        }
    }

    private String validateSubject(String raw) {
        String trimmed = validateRequiredTrimmed(raw, "subject", MAX_SUBJECT_LENGTH);
        if (trimmed.indexOf('\n') >= 0 || trimmed.indexOf('\r') >= 0) {
            throw new TicketApiException(HttpStatus.BAD_REQUEST, "INVALID_SUBJECT",
                    "Subject must be a single line of text.");
        }
        return trimmed;
    }

    private String validateDescription(String raw) {
        if (raw == null || raw.isBlank()) {
            throw new TicketApiException(HttpStatus.BAD_REQUEST, "INVALID_DESCRIPTION",
                    "Description is required.");
        }
        return raw.trim();
    }

    private String validateRequiredTrimmed(String raw, String field, int maxLen) {
        if (raw == null || raw.isBlank()) {
            throw new TicketApiException(HttpStatus.BAD_REQUEST, "INVALID_REQUEST",
                    "Field '" + field + "' is required.");
        }
        String trimmed = raw.trim();
        if (trimmed.length() > maxLen) {
            throw new TicketApiException(HttpStatus.BAD_REQUEST, "INVALID_REQUEST",
                    "Field '" + field + "' must not exceed " + maxLen + " characters.");
        }
        return trimmed;
    }

    private void validateDateRange(LocalDate from, LocalDate to, String label) {
        if (from != null && to != null && from.isAfter(to)) {
            throw new TicketApiException(HttpStatus.BAD_REQUEST, "INVALID_DATE_RANGE",
                    "Invalid " + label + " date range: 'from' must not be after 'to'.");
        }
    }

    private String blankToNull(String value) {
        if (value == null) {
            return null;
        }
        String trimmed = value.trim();
        return trimmed.isEmpty() ? null : trimmed;
    }

    private String capAudit(String text) {
        return text.length() <= 255 ? text : text.substring(0, 255);
    }
}
