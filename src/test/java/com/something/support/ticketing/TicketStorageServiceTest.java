package com.something.support.ticketing;

import com.something.support.ticketing.dto.TicketReconciliationReport;
import com.something.support.ticketing.entity.TicketAttachment;
import com.something.support.ticketing.service.TicketApiException;
import com.something.support.ticketing.service.TicketStorageService;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;
import org.springframework.core.io.Resource;
import org.springframework.mock.web.MockMultipartFile;

import java.io.ByteArrayOutputStream;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.time.LocalDateTime;
import java.util.List;
import java.util.zip.ZipEntry;
import java.util.zip.ZipOutputStream;

import static org.junit.jupiter.api.Assertions.*;

class TicketStorageServiceTest {

    @TempDir
    Path tempDir;

    private static byte[] pngBytes() {
        return new byte[]{(byte) 0x89, 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A, 0x00, 0x00, 0x00, 0x0D};
    }

    private static byte[] pdfBytes() {
        return "%PDF-1.4\n1 0 obj\n<<>>\nendobj\n".getBytes(StandardCharsets.US_ASCII);
    }

    private static byte[] validDocxBytes() throws Exception {
        ByteArrayOutputStream baos = new ByteArrayOutputStream();
        try (ZipOutputStream zos = new ZipOutputStream(baos)) {
            zos.putNextEntry(new ZipEntry("[Content_Types].xml"));
            zos.write("<Types/>".getBytes(StandardCharsets.UTF_8));
            zos.closeEntry();
            zos.putNextEntry(new ZipEntry("word/document.xml"));
            zos.write("<document/>".getBytes(StandardCharsets.UTF_8));
            zos.closeEntry();
        }
        return baos.toByteArray();
    }

    @Test
    void validate_acceptsMatchingMagicBytesAndStoresAtomically() throws Exception {
        TicketStorageService storage = new TicketStorageService(tempDir.toString());

        MockMultipartFile png = new MockMultipartFile("files", "shot.png", "image/png", pngBytes());
        MockMultipartFile pdf = new MockMultipartFile("files", "spec.pdf", "application/pdf", pdfBytes());
        MockMultipartFile docx = new MockMultipartFile("files", "notes.docx",
                "application/vnd.openxmlformats-officedocument.wordprocessingml.document", validDocxBytes());
        MockMultipartFile txt = new MockMultipartFile("files", "log.txt", "text/plain",
                "hello world\nline 2".getBytes(StandardCharsets.UTF_8));

        List<TicketStorageService.StoredFile> stored = storage.storeAll(List.of(
                storage.validate(png),
                storage.validate(pdf),
                storage.validate(docx),
                storage.validate(txt)
        ));

        assertEquals(4, stored.size());
        for (TicketStorageService.StoredFile sf : stored) {
            Path p = storage.resolveSafe(sf.storedFilename());
            assertTrue(Files.exists(p));
            assertTrue(p.startsWith(tempDir.toAbsolutePath().normalize()));
        }

        storage.deleteAll(stored.stream().map(TicketStorageService.StoredFile::storedFilename).toList());
        for (TicketStorageService.StoredFile sf : stored) {
            assertFalse(Files.exists(storage.resolveSafe(sf.storedFilename())));
        }
    }

    @Test
    void validate_rejectsSpoofedSignatureTraversalAndDisallowedTypes() {
        TicketStorageService storage = new TicketStorageService(tempDir.toString());

        MockMultipartFile spoofedPng = new MockMultipartFile(
                "files", "fake.png", "image/png", "not-a-png".getBytes(StandardCharsets.UTF_8));
        assertThrows(TicketApiException.class, () -> storage.validate(spoofedPng));

        MockMultipartFile traversal = new MockMultipartFile(
                "files", "../evil.txt", "text/plain", "hi".getBytes(StandardCharsets.UTF_8));
        assertThrows(TicketApiException.class, () -> storage.validate(traversal));

        MockMultipartFile html = new MockMultipartFile(
                "files", "page.html", "text/html", "<script>alert(1)</script>".getBytes(StandardCharsets.UTF_8));
        assertThrows(TicketApiException.class, () -> storage.validate(html));

        MockMultipartFile empty = new MockMultipartFile("files", "empty.txt", "text/plain", new byte[0]);
        assertThrows(TicketApiException.class, () -> storage.validate(empty));
    }

    @Test
    void loadAsResource_missingFileThrowsAttachmentFileMissing() {
        TicketStorageService storage = new TicketStorageService(tempDir.toString());
        TicketAttachment att = TicketAttachment.builder()
                .attachmentId(99L)
                .ticketId(10L)
                .originalFilename("gone.png")
                .storedFilename("2026/missing-uuid.png")
                .contentType("image/png")
                .fileSize(123L)
                .uploadedBy("alice")
                .uploadedAt(LocalDateTime.now())
                .build();

        TicketApiException ex = assertThrows(TicketApiException.class, () -> storage.loadAsResource(att));
        assertEquals("ATTACHMENT_FILE_MISSING", ex.getCode());
        assertEquals(404, ex.getStatus().value());
        assertFalse(ex.getMessage().contains(tempDir.toString()));
    }

    @Test
    void reconcile_detectsMissingAndOrphanFilesWithoutDeleting() throws Exception {
        TicketStorageService storage = new TicketStorageService(tempDir.toString());
        List<TicketStorageService.StoredFile> stored = storage.storeAll(List.of(
                storage.validate(new MockMultipartFile("files", "ok.pdf", "application/pdf", pdfBytes()))
        ));
        String existingKey = stored.get(0).storedFilename();

        Path orphan = tempDir.resolve("2026/orphan-file.txt");
        Files.createDirectories(orphan.getParent());
        Files.writeString(orphan, "orphan");

        TicketAttachment existingAtt = TicketAttachment.builder()
                .attachmentId(1L).ticketId(1L).storedFilename(existingKey).build();
        TicketAttachment missingAtt = TicketAttachment.builder()
                .attachmentId(2L).ticketId(1L).storedFilename("2026/missing.pdf").build();

        TicketReconciliationReport report = storage.reconcile(List.of(existingAtt, missingAtt));
        assertEquals(1, report.missingFiles().size());
        assertEquals(2L, report.missingFiles().get(0).attachmentId());
        assertEquals(List.of("2026/orphan-file.txt"), report.orphanFiles());

        // Ensure reconciliation is read-only and files still exist
        assertTrue(Files.exists(orphan));
        Resource resource = storage.loadAsResource(existingAtt);
        assertTrue(resource.exists());
    }
}
