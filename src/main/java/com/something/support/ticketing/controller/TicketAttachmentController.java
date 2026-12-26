package com.something.support.ticketing.controller;

import com.something.support.ticketing.dto.TicketAttachmentResponse;
import com.something.support.ticketing.dto.TicketReconciliationReport;
import com.something.support.ticketing.service.TicketService;
import lombok.RequiredArgsConstructor;
import org.springframework.core.io.Resource;
import org.springframework.http.ContentDisposition;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.Authentication;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.multipart.MultipartFile;

import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.List;

@RestController
@RequestMapping("/api/tickets")
@RequiredArgsConstructor
public class TicketAttachmentController {

    private final TicketService ticketService;

    @PostMapping(value = "/{id}/attachments", consumes = MediaType.MULTIPART_FORM_DATA_VALUE)
    public ResponseEntity<List<TicketAttachmentResponse>> uploadAttachments(
            @PathVariable Long id,
            @RequestParam(value = "file", required = false) MultipartFile file,
            @RequestParam(value = "files", required = false) List<MultipartFile> files,
            Authentication auth
    ) {
        List<MultipartFile> combined = new ArrayList<>();
        if (file != null) {
            combined.add(file);
        }
        if (files != null) {
            combined.addAll(files);
        }
        List<TicketAttachmentResponse> created = ticketService.addAttachments(id, combined, auth.getName());
        return ResponseEntity.status(HttpStatus.CREATED).body(created);
    }

    @GetMapping("/{id}/attachments/{attachmentId}")
    public ResponseEntity<Resource> downloadAttachment(
            @PathVariable Long id,
            @PathVariable Long attachmentId,
            @RequestParam(defaultValue = "false") boolean preview,
            Authentication auth
    ) {
        TicketService.DownloadableAttachment downloadable = ticketService
                .downloadAttachment(id, attachmentId, preview, auth.getName());

        ContentDisposition disposition = (downloadable.inlinePreview()
                ? ContentDisposition.inline()
                : ContentDisposition.attachment())
                .filename(downloadable.metadata().getOriginalFilename(), StandardCharsets.UTF_8)
                .build();

        return ResponseEntity.ok()
                .header(HttpHeaders.CONTENT_DISPOSITION, disposition.toString())
                .header("X-Content-Type-Options", "nosniff")
                .contentType(MediaType.parseMediaType(downloadable.metadata().getContentType()))
                .contentLength(downloadable.metadata().getFileSize())
                .body(downloadable.resource());
    }

    @GetMapping("/attachments/reconcile")
    public TicketReconciliationReport reconcileAttachments() {
        return ticketService.reconcileAttachments();
    }
}
