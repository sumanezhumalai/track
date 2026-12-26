package com.something.support.ticketing.service;

import com.something.support.ticketing.dto.TicketReconciliationReport;
import com.something.support.ticketing.entity.TicketAttachment;
import lombok.extern.slf4j.Slf4j;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.core.io.InputStreamResource;
import org.springframework.core.io.Resource;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.web.multipart.MultipartFile;

import java.io.ByteArrayInputStream;
import java.io.IOException;
import java.io.InputStream;
import java.nio.ByteBuffer;
import java.nio.charset.CharacterCodingException;
import java.nio.charset.CodingErrorAction;
import java.nio.charset.StandardCharsets;
import java.nio.file.*;
import java.time.LocalDate;
import java.util.*;
import java.util.stream.Stream;
import java.util.zip.ZipEntry;
import java.util.zip.ZipInputStream;

/**
 * External filesystem storage for ticket attachments.
 * PostgreSQL stores metadata only; bytes live under {@code app.tickets.upload-dir}.
 */
@Service
@Slf4j
public class TicketStorageService {

    public static final long MAX_FILE_SIZE_BYTES = 10L * 1024L * 1024L;
    private static final String TEMP_DIR_NAME = ".tmp";

    private static final Map<String, String> EXTENSION_TO_MIME = Map.ofEntries(
            Map.entry("png", "image/png"),
            Map.entry("jpg", "image/jpeg"),
            Map.entry("jpeg", "image/jpeg"),
            Map.entry("gif", "image/gif"),
            Map.entry("webp", "image/webp"),
            Map.entry("pdf", "application/pdf"),
            Map.entry("doc", "application/msword"),
            Map.entry("docx", "application/vnd.openxmlformats-officedocument.wordprocessingml.document"),
            Map.entry("txt", "text/plain")
    );

    private static final Set<String> PREVIEWABLE_MIMES = Set.of(
            "image/png", "image/jpeg", "image/gif", "image/webp", "application/pdf"
    );

    private static final Set<String> DISALLOWED_DECLARED_MIMES = Set.of(
            "text/html", "application/xhtml+xml", "image/svg+xml",
            "application/javascript", "text/javascript", "application/x-msdownload",
            "application/x-sh", "application/x-executable"
    );

    private final Path rootDir;

    public TicketStorageService(@Value("${app.tickets.upload-dir:./data/tickets}") String uploadDir) {
        if (uploadDir == null || uploadDir.isBlank()) {
            throw new IllegalArgumentException("app.tickets.upload-dir must not be blank");
        }
        this.rootDir = Paths.get(uploadDir).toAbsolutePath().normalize();
    }

    public record ValidatedUpload(
            String originalFilename,
            String extension,
            String detectedContentType,
            long fileSize,
            byte[] bytes
    ) {
    }

    public record StoredFile(
            String originalFilename,
            String storedFilename,
            String contentType,
            long fileSize
    ) {
    }

    public static boolean isPreviewableContentType(String contentType) {
        return contentType != null && PREVIEWABLE_MIMES.contains(contentType.toLowerCase(Locale.ROOT));
    }

    public ValidatedUpload validate(MultipartFile file) {
        if (file == null || file.isEmpty() || file.getSize() <= 0) {
            throw new TicketApiException(HttpStatus.BAD_REQUEST, "INVALID_ATTACHMENT",
                    "Attachment file must not be empty.");
        }
        if (file.getSize() > MAX_FILE_SIZE_BYTES) {
            throw new TicketApiException(HttpStatus.PAYLOAD_TOO_LARGE, "ATTACHMENT_TOO_LARGE",
                    "Attachment exceeds the maximum allowed size of 10 MB.");
        }

        String rawName = file.getOriginalFilename();
        String originalFilename = sanitizeOriginalFilename(rawName);
        String ext = extractExtension(originalFilename);
        if (!EXTENSION_TO_MIME.containsKey(ext)) {
            throw new TicketApiException(HttpStatus.BAD_REQUEST, "UNSUPPORTED_FILE_TYPE",
                    "Unsupported file type. Allowed types: png, jpg, jpeg, gif, webp, pdf, doc, docx, txt.");
        }

        String declaredContentType = file.getContentType();
        if (declaredContentType != null) {
            String normalizedMime = declaredContentType.split(";")[0].trim().toLowerCase(Locale.ROOT);
            if (DISALLOWED_DECLARED_MIMES.contains(normalizedMime)) {
                throw new TicketApiException(HttpStatus.BAD_REQUEST, "UNSUPPORTED_FILE_TYPE",
                        "Disallowed attachment content type.");
            }
        }

        byte[] bytes;
        try {
            bytes = file.getBytes();
        } catch (IOException e) {
            throw new TicketApiException(HttpStatus.BAD_REQUEST, "ATTACHMENT_READ_FAILED",
                    "Unable to read uploaded attachment.");
        }

        if (bytes.length == 0) {
            throw new TicketApiException(HttpStatus.BAD_REQUEST, "INVALID_ATTACHMENT",
                    "Attachment file must not be empty.");
        }
        if (bytes.length > MAX_FILE_SIZE_BYTES) {
            throw new TicketApiException(HttpStatus.PAYLOAD_TOO_LARGE, "ATTACHMENT_TOO_LARGE",
                    "Attachment exceeds the maximum allowed size of 10 MB.");
        }

        if (!matchesSignature(ext, bytes)) {
            throw new TicketApiException(HttpStatus.BAD_REQUEST, "INVALID_FILE_SIGNATURE",
                    "Attachment content does not match the declared file type: ." + ext);
        }

        String canonicalMime = EXTENSION_TO_MIME.get(ext);
        return new ValidatedUpload(originalFilename, ext, canonicalMime, bytes.length, bytes);
    }

    /**
     * Writes all validated uploads to temp files inside the storage root, then atomically moves
     * them into final year-partitioned locations. Cleans up any written files if an error occurs.
     */
    public List<StoredFile> storeAll(List<ValidatedUpload> uploads) {
        if (uploads == null || uploads.isEmpty()) {
            return List.of();
        }

        List<StoredFile> stored = new ArrayList<>(uploads.size());
        Path tempDir = rootDir.resolve(TEMP_DIR_NAME).normalize();
        try {
            Files.createDirectories(tempDir);
            String year = String.valueOf(LocalDate.now().getYear());
            Path yearDir = resolveSafe(year);
            Files.createDirectories(yearDir);

            for (ValidatedUpload upload : uploads) {
                String storageKey = year + "/" + UUID.randomUUID() + "." + upload.extension();
                Path finalPath = resolveSafe(storageKey);
                Path tempPath = Files.createTempFile(tempDir, "upload-", ".tmp");
                try {
                    Files.write(tempPath, upload.bytes(), StandardOpenOption.WRITE, StandardOpenOption.TRUNCATE_EXISTING);
                    moveAtomically(tempPath, finalPath);
                    stored.add(new StoredFile(
                            upload.originalFilename(),
                            storageKey,
                            upload.detectedContentType(),
                            upload.fileSize()
                    ));
                } catch (IOException ex) {
                    deleteQuietly(tempPath, "temp upload file");
                    throw ex;
                }
            }
            return stored;
        } catch (IOException ex) {
            deleteAll(stored.stream().map(StoredFile::storedFilename).toList());
            log.error("Failed to store ticket attachments: {}", ex.getMessage());
            throw new TicketApiException(HttpStatus.INTERNAL_SERVER_ERROR, "ATTACHMENT_STORAGE_ERROR",
                    "Failed to store attachment files. Please try again.");
        }
    }

    public void deleteAll(Collection<String> storageKeys) {
        if (storageKeys == null || storageKeys.isEmpty()) {
            return;
        }
        for (String key : storageKeys) {
            try {
                Path path = resolveSafe(key);
                Files.deleteIfExists(path);
            } catch (Exception ex) {
                log.error("COMPENSATION CLEANUP FAILED for storageKey={}: {}", key, ex.getMessage());
            }
        }
    }

    public Resource loadAsResource(TicketAttachment attachment) {
        Path resolved = resolveSafe(attachment.getStoredFilename());
        if (!Files.exists(resolved) || !Files.isRegularFile(resolved)) {
            log.error("ATTACHMENT_FILE_MISSING ticketId={} attachmentId={} storageKey={}",
                    attachment.getTicketId(), attachment.getAttachmentId(), attachment.getStoredFilename());
            throw new TicketApiException(
                    HttpStatus.NOT_FOUND,
                    "ATTACHMENT_FILE_MISSING",
                    "This attachment is currently unavailable. Please contact support."
            );
        }
        try {
            InputStream stream = Files.newInputStream(resolved, StandardOpenOption.READ);
            return new InputStreamResource(stream);
        } catch (IOException ex) {
            log.error("ATTACHMENT_FILE_UNREADABLE ticketId={} attachmentId={} storageKey={} err={}",
                    attachment.getTicketId(), attachment.getAttachmentId(), attachment.getStoredFilename(), ex.getMessage());
            throw new TicketApiException(
                    HttpStatus.NOT_FOUND,
                    "ATTACHMENT_FILE_MISSING",
                    "This attachment is currently unavailable. Please contact support."
            );
        }
    }

    /**
     * Read-only reconciliation comparing DB attachment metadata against files on disk.
     * Never deletes metadata or files automatically.
     */
    public TicketReconciliationReport reconcile(List<TicketAttachment> attachments) {
        List<TicketReconciliationReport.MissingFileEntry> missing = new ArrayList<>();
        Set<String> knownKeys = new HashSet<>();

        for (TicketAttachment attachment : attachments) {
            String key = attachment.getStoredFilename();
            knownKeys.add(key);
            try {
                Path path = resolveSafe(key);
                if (!Files.exists(path) || !Files.isRegularFile(path)) {
                    missing.add(new TicketReconciliationReport.MissingFileEntry(
                            attachment.getAttachmentId(),
                            attachment.getTicketId(),
                            key
                    ));
                }
            } catch (TicketApiException ex) {
                missing.add(new TicketReconciliationReport.MissingFileEntry(
                        attachment.getAttachmentId(),
                        attachment.getTicketId(),
                        key
                ));
            }
        }

        List<String> orphans = new ArrayList<>();
        if (Files.isDirectory(rootDir)) {
            try (Stream<Path> walk = Files.walk(rootDir)) {
                walk.filter(Files::isRegularFile).forEach(path -> {
                    Path rel = rootDir.relativize(path);
                    if (rel.getNameCount() > 0 && TEMP_DIR_NAME.equals(rel.getName(0).toString())) {
                        return;
                    }
                    String key = rel.toString().replace('\\', '/');
                    if (!knownKeys.contains(key)) {
                        orphans.add(key);
                    }
                });
            } catch (IOException ex) {
                log.error("Failed to walk ticket upload directory during reconciliation: {}", ex.getMessage());
                throw new TicketApiException(HttpStatus.INTERNAL_SERVER_ERROR, "RECONCILIATION_ERROR",
                        "Failed to inspect attachment storage directory.");
            }
        }
        orphans.sort(String::compareTo);
        return new TicketReconciliationReport(missing, orphans);
    }

    public Path resolveSafe(String storageKey) {
        if (storageKey == null || storageKey.isBlank()
                || storageKey.contains("\0")
                || storageKey.contains("\\")
                || storageKey.startsWith("/")) {
            throw new TicketApiException(HttpStatus.BAD_REQUEST, "INVALID_STORAGE_KEY",
                    "Invalid attachment reference.");
        }
        Path resolved = rootDir.resolve(storageKey).normalize();
        if (!resolved.startsWith(rootDir) || resolved.equals(rootDir)) {
            throw new TicketApiException(HttpStatus.BAD_REQUEST, "INVALID_STORAGE_KEY",
                    "Invalid attachment reference.");
        }
        return resolved;
    }

    public static String sanitizeOriginalFilename(String raw) {
        if (raw == null || raw.isBlank()) {
            throw new TicketApiException(HttpStatus.BAD_REQUEST, "INVALID_FILENAME",
                    "Attachment filename must not be blank.");
        }
        if (raw.contains("\0") || raw.contains("..") || raw.contains("/") || raw.contains("\\")) {
            throw new TicketApiException(HttpStatus.BAD_REQUEST, "INVALID_FILENAME",
                    "Attachment filename contains disallowed path characters.");
        }
        String cleaned = raw.trim().replaceAll("[\\r\\n\\t\"<>|:*?]", "_");
        if (cleaned.isEmpty() || cleaned.equals(".")) {
            throw new TicketApiException(HttpStatus.BAD_REQUEST, "INVALID_FILENAME",
                    "Attachment filename is invalid.");
        }
        if (cleaned.length() > 255) {
            String ext = extractExtension(cleaned);
            String suffix = ext.isEmpty() ? "" : "." + ext;
            cleaned = cleaned.substring(0, 255 - suffix.length()) + suffix;
        }
        return cleaned;
    }

    private static String extractExtension(String filename) {
        int idx = filename.lastIndexOf('.');
        if (idx <= 0 || idx == filename.length() - 1) {
            return "";
        }
        return filename.substring(idx + 1).toLowerCase(Locale.ROOT);
    }

    private void moveAtomically(Path source, Path target) throws IOException {
        try {
            Files.move(source, target, StandardCopyOption.ATOMIC_MOVE, StandardCopyOption.REPLACE_EXISTING);
        } catch (AtomicMoveNotSupportedException ex) {
            Files.move(source, target, StandardCopyOption.REPLACE_EXISTING);
        }
    }

    private void deleteQuietly(Path path, String label) {
        try {
            Files.deleteIfExists(path);
        } catch (IOException ex) {
            log.warn("Failed to remove {}: {}", label, ex.getMessage());
        }
    }

    private boolean matchesSignature(String ext, byte[] bytes) {
        return switch (ext) {
            case "png" -> startsWith(bytes, new byte[]{(byte) 0x89, 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A});
            case "jpg", "jpeg" -> startsWith(bytes, new byte[]{(byte) 0xFF, (byte) 0xD8, (byte) 0xFF});
            case "gif" -> startsWithAscii(bytes, "GIF87a") || startsWithAscii(bytes, "GIF89a");
            case "webp" -> bytes.length >= 12
                    && startsWithAscii(bytes, "RIFF")
                    && bytes[8] == 'W' && bytes[9] == 'E' && bytes[10] == 'B' && bytes[11] == 'P';
            case "pdf" -> startsWithAscii(bytes, "%PDF-");
            case "doc" -> startsWith(bytes, new byte[]{
                    (byte) 0xD0, (byte) 0xCF, 0x11, (byte) 0xE0, (byte) 0xA1, (byte) 0xB1, 0x1A, (byte) 0xE1
            });
            case "docx" -> isValidDocx(bytes);
            case "txt" -> isValidUtf8Text(bytes);
            default -> false;
        };
    }

    private boolean startsWith(byte[] data, byte[] prefix) {
        if (data.length < prefix.length) {
            return false;
        }
        for (int i = 0; i < prefix.length; i++) {
            if (data[i] != prefix[i]) {
                return false;
            }
        }
        return true;
    }

    private boolean startsWithAscii(byte[] data, String ascii) {
        return startsWith(data, ascii.getBytes(StandardCharsets.US_ASCII));
    }

    private boolean isValidDocx(byte[] bytes) {
        if (!startsWith(bytes, new byte[]{0x50, 0x4B, 0x03, 0x04})) {
            return false;
        }
        boolean hasContentTypes = false;
        boolean hasWordEntry = false;
        try (ZipInputStream zis = new ZipInputStream(new ByteArrayInputStream(bytes))) {
            ZipEntry entry;
            int count = 0;
            while ((entry = zis.getNextEntry()) != null && count < 500) {
                count++;
                String name = entry.getName();
                if ("[Content_Types].xml".equals(name)) {
                    hasContentTypes = true;
                } else if (name.startsWith("word/")) {
                    hasWordEntry = true;
                }
                if (hasContentTypes && hasWordEntry) {
                    return true;
                }
            }
        } catch (IOException ex) {
            return false;
        }
        return false;
    }

    private boolean isValidUtf8Text(byte[] bytes) {
        for (byte b : bytes) {
            int unsigned = b & 0xFF;
            if (unsigned == 0x00 || (unsigned < 0x20 && unsigned != '\t' && unsigned != '\n' && unsigned != '\r' && unsigned != '\f' && unsigned != '\b')) {
                return false;
            }
        }
        try {
            StandardCharsets.UTF_8.newDecoder()
                    .onMalformedInput(CodingErrorAction.REPORT)
                    .onUnmappableCharacter(CodingErrorAction.REPORT)
                    .decode(ByteBuffer.wrap(bytes));
            return true;
        } catch (CharacterCodingException ex) {
            return false;
        }
    }
}
