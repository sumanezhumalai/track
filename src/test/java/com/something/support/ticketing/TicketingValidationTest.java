package com.something.support.ticketing;

import com.something.support.core.audit.AuditService;
import com.something.support.core.maintenance.MaintenanceInterceptor;
import com.something.support.core.maintenance.MaintenanceService;
import com.something.support.core.maintenance.dto.MaintenanceStatusResponse;
import com.something.support.ticketing.dto.TicketOptionsResponse;
import com.something.support.ticketing.entity.ModuleListItem;
import com.something.support.ticketing.repository.ModuleListRepository;
import com.something.support.ticketing.repository.TicketAttachmentRepository;
import com.something.support.ticketing.repository.TicketRepository;
import com.something.support.ticketing.service.*;
import org.junit.jupiter.api.AfterAll;
import org.junit.jupiter.api.BeforeAll;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.TestInstance;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.web.server.LocalServerPort;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.mock.web.MockHttpServletRequest;
import org.springframework.mock.web.MockHttpServletResponse;
import org.springframework.mock.web.MockMultipartFile;
import org.springframework.test.context.DynamicPropertyRegistry;
import org.springframework.test.context.DynamicPropertySource;
import org.springframework.transaction.support.TransactionTemplate;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.ObjectMapper;

import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.net.CookieManager;
import java.net.CookiePolicy;
import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.time.LocalDate;
import java.time.LocalDateTime;
import java.util.*;
import java.util.stream.Stream;
import java.util.zip.ZipEntry;
import java.util.zip.ZipOutputStream;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.*;

@SpringBootTest(webEnvironment = SpringBootTest.WebEnvironment.RANDOM_PORT)
@TestInstance(TestInstance.Lifecycle.PER_CLASS)
class TicketingValidationTest {

    private static final Path UPLOAD_TEMP_DIR;
    private static final byte[] PDF_BYTES = "%PDF-1.4\n1 0 obj\n<<>>\nendobj\n".getBytes(StandardCharsets.US_ASCII);

    static {
        try {
            UPLOAD_TEMP_DIR = Files.createTempDirectory("egssupport-ticketing-val-");
        } catch (IOException e) {
            throw new RuntimeException(e);
        }
    }

    @DynamicPropertySource
    static void registerProps(DynamicPropertyRegistry registry) {
        registry.add("app.tickets.upload-dir", UPLOAD_TEMP_DIR::toString);
    }

    @LocalServerPort
    int port;

    @Autowired
    JdbcTemplate jdbcTemplate;

    private final ObjectMapper mapper = new ObjectMapper();
    private Long initialMaxAuditId;

    private Long activeProjectId;
    private Long activeVersionId;
    private Long inactiveVersionId;
    private Long otherProjectId;
    private Long otherProjectVersionId;
    private Long inactiveProjectId;
    private Long activeModuleId;
    private Long inactiveModuleId;

    private String prefix;

    private String base() {
        return "http://localhost:" + port + "/egssupport";
    }

    @BeforeAll
    void setup() {
        initialMaxAuditId = jdbcTemplate.queryForObject("SELECT COALESCE(MAX(id), 0) FROM core.\"Audits\"", Long.class);
        prefix = "ValTest_" + UUID.randomUUID().toString().substring(0, 8);

        activeProjectId = jdbcTemplate.queryForObject(
                "INSERT INTO kanban.project (project_name, description, created_by, created_at, is_active) VALUES (?, 'temp', 'test_admin', NOW(), TRUE) RETURNING project_id",
                Long.class, prefix + "_active"
        );
        activeVersionId = jdbcTemplate.queryForObject(
                "INSERT INTO kanban.project_version (project_id, version_number, label, release_notes, created_by, created_at, is_active) VALUES (?, 1, 'v1.2.3', 'temp', 'test_admin', NOW(), TRUE) RETURNING version_id",
                Long.class, activeProjectId
        );
        inactiveVersionId = jdbcTemplate.queryForObject(
                "INSERT INTO kanban.project_version (project_id, version_number, label, release_notes, created_by, created_at, is_active) VALUES (?, 2, 'v2-old', 'temp', 'test_admin', NOW(), FALSE) RETURNING version_id",
                Long.class, activeProjectId
        );
        otherProjectId = jdbcTemplate.queryForObject(
                "INSERT INTO kanban.project (project_name, description, created_by, created_at, is_active) VALUES (?, 'temp', 'test_admin', NOW(), TRUE) RETURNING project_id",
                Long.class, prefix + "_other"
        );
        otherProjectVersionId = jdbcTemplate.queryForObject(
                "INSERT INTO kanban.project_version (project_id, version_number, label, release_notes, created_by, created_at, is_active) VALUES (?, 1, 'v1-other', 'temp', 'test_admin', NOW(), TRUE) RETURNING version_id",
                Long.class, otherProjectId
        );
        inactiveProjectId = jdbcTemplate.queryForObject(
                "INSERT INTO kanban.project (project_name, description, created_by, created_at, is_active) VALUES (?, 'temp', 'test_admin', NOW(), FALSE) RETURNING project_id",
                Long.class, prefix + "_inactive"
        );
        activeModuleId = jdbcTemplate.queryForObject(
                "INSERT INTO ticketing.modulelist (\"Moduletext\", is_active, created_by, created_at) VALUES (?, TRUE, 'test_admin', NOW()) RETURNING modulelist_id",
                Long.class, prefix + "_mod_active"
        );
        inactiveModuleId = jdbcTemplate.queryForObject(
                "INSERT INTO ticketing.modulelist (\"Moduletext\", is_active, created_by, created_at) VALUES (?, FALSE, 'test_admin', NOW()) RETURNING modulelist_id",
                Long.class, prefix + "_mod_inactive"
        );
    }

    @AfterAll
    void cleanup() throws Exception {
        jdbcTemplate.update("DELETE FROM ticketing.ticket WHERE product_name LIKE ? OR module_text LIKE ?",
                prefix + "%", prefix + "%");
        jdbcTemplate.update("DELETE FROM ticketing.modulelist WHERE \"Moduletext\" LIKE ?", prefix + "%");
        jdbcTemplate.update("DELETE FROM kanban.project WHERE project_name LIKE ?", prefix + "%");
        if (initialMaxAuditId != null) {
            jdbcTemplate.update("DELETE FROM core.\"Audits\" WHERE id > ?", initialMaxAuditId);
        }
        if (Files.exists(UPLOAD_TEMP_DIR)) {
            try (Stream<Path> walk = Files.walk(UPLOAD_TEMP_DIR)) {
                walk.sorted(Comparator.reverseOrder()).forEach(path -> {
                    try {
                        Files.deleteIfExists(path);
                    } catch (IOException ignored) {
                    }
                });
            }
        }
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

    private HttpClient client() {
        return HttpClient.newBuilder()
                .cookieHandler(new CookieManager(null, CookiePolicy.ACCEPT_ALL))
                .build();
    }

    private void login(HttpClient client, String username, String password) throws Exception {
        String body = mapper.writeValueAsString(Map.of("name", username, "password", password));
        HttpResponse<String> resp = client.send(HttpRequest.newBuilder()
                .uri(URI.create(base() + "/api/auth/login"))
                .header("Content-Type", "application/json")
                .POST(HttpRequest.BodyPublishers.ofString(body))
                .build(), HttpResponse.BodyHandlers.ofString());
        assertEquals(200, resp.statusCode(), "Login failed: " + resp.body());
    }

    private HttpResponse<String> get(HttpClient client, String path) throws Exception {
        return client.send(HttpRequest.newBuilder()
                .uri(URI.create(base() + path))
                .GET()
                .build(), HttpResponse.BodyHandlers.ofString());
    }

    private HttpResponse<byte[]> getBytes(HttpClient client, String path) throws Exception {
        return client.send(HttpRequest.newBuilder()
                .uri(URI.create(base() + path))
                .GET()
                .build(), HttpResponse.BodyHandlers.ofByteArray());
    }

    private HttpResponse<String> patchJson(HttpClient client, String path, String json) throws Exception {
        return client.send(HttpRequest.newBuilder()
                .uri(URI.create(base() + path))
                .header("Content-Type", "application/json")
                .method("PATCH", HttpRequest.BodyPublishers.ofString(json))
                .build(), HttpResponse.BodyHandlers.ofString());
    }

    private HttpResponse<String> postMultipart(
            HttpClient client,
            String path,
            Map<String, String> fields,
            String fileField,
            String filename,
            String contentType,
            byte[] fileBytes
    ) throws Exception {
        String boundary = "----EgsVal" + UUID.randomUUID();
        ByteArrayOutputStream baos = new ByteArrayOutputStream();
        for (Map.Entry<String, String> entry : fields.entrySet()) {
            baos.write(("--" + boundary + "\r\n").getBytes(StandardCharsets.UTF_8));
            baos.write(("Content-Disposition: form-data; name=\"" + entry.getKey() + "\"\r\n\r\n").getBytes(StandardCharsets.UTF_8));
            baos.write((entry.getValue() + "\r\n").getBytes(StandardCharsets.UTF_8));
        }
        if (fileBytes != null) {
            baos.write(("--" + boundary + "\r\n").getBytes(StandardCharsets.UTF_8));
            baos.write(("Content-Disposition: form-data; name=\"" + fileField + "\"; filename=\"" + filename + "\"\r\n").getBytes(StandardCharsets.UTF_8));
            baos.write(("Content-Type: " + contentType + "\r\n\r\n").getBytes(StandardCharsets.UTF_8));
            baos.write(fileBytes);
            baos.write("\r\n".getBytes(StandardCharsets.UTF_8));
        }
        baos.write(("--" + boundary + "--\r\n").getBytes(StandardCharsets.UTF_8));

        return client.send(HttpRequest.newBuilder()
                .uri(URI.create(base() + path))
                .header("Content-Type", "multipart/form-data; boundary=" + boundary)
                .POST(HttpRequest.BodyPublishers.ofByteArray(baos.toByteArray()))
                .build(), HttpResponse.BodyHandlers.ofString());
    }

    @Test
    void maintenanceInterceptor_blocksTicketsWhenEnabled() throws Exception {
        MaintenanceService ms = mock(MaintenanceService.class);
        when(ms.getStatus("tickets")).thenReturn(Optional.of(
                new MaintenanceStatusResponse("tickets", true, "Ticketing maintenance", "admin", LocalDateTime.now())
        ));
        when(ms.getEffectiveMessage("tickets")).thenReturn("Ticketing maintenance");

        MaintenanceInterceptor interceptor = new MaintenanceInterceptor(ms, new ObjectMapper());
        MockHttpServletRequest req = new MockHttpServletRequest("GET", "/egssupport/api/tickets/options");
        req.setContextPath("/egssupport");
        MockHttpServletResponse res = new MockHttpServletResponse();

        assertFalse(interceptor.preHandle(req, res, new Object()));
        assertEquals(503, res.getStatus());
        JsonNode json = mapper.readTree(res.getContentAsString());
        assertEquals("tickets", json.get("service").asText());
        assertTrue(json.get("maintenance").asBoolean());
    }

    @Test
    void dbFailureAfterFileWrite_triggersCompensatingFileCleanup() {
        TicketRepository ticketRepo = mock(TicketRepository.class);
        ModuleListRepository moduleRepo = mock(ModuleListRepository.class);
        TicketAttachmentRepository attRepo = mock(TicketAttachmentRepository.class);
        TicketReferenceLookupService lookup = mock(TicketReferenceLookupService.class);
        TicketHistoryService history = mock(TicketHistoryService.class);
        TicketStorageService storage = mock(TicketStorageService.class);
        TicketNotificationService notify = mock(TicketNotificationService.class);
        AuditService audit = mock(AuditService.class);
        TransactionTemplate tx = mock(TransactionTemplate.class);

        when(lookup.findActiveProductById(1L))
                .thenReturn(Optional.of(new TicketOptionsResponse.ProductOption(1L, "Proj")));
        when(moduleRepo.findById(2L))
                .thenReturn(Optional.of(ModuleListItem.builder().modulelistId(2L).moduleText("Mod").isActive(true).build()));
        when(lookup.findDeveloperByName("alice"))
                .thenReturn(Optional.of(new TicketOptionsResponse.DeveloperOption("alice", "Dev", "DevSupport")));

        TicketStorageService.ValidatedUpload vu = new TicketStorageService.ValidatedUpload(
                "file.pdf", "pdf", "application/pdf", PDF_BYTES.length, PDF_BYTES);
        when(storage.validate(any())).thenReturn(vu);
        when(storage.storeAll(any())).thenReturn(List.of(
                new TicketStorageService.StoredFile("file.pdf", "2026/compensated.pdf", "application/pdf", PDF_BYTES.length)
        ));
        when(tx.execute(any())).thenThrow(new RuntimeException("Simulated DB failure"));

        TicketService service = new TicketService(ticketRepo, moduleRepo, attRepo, lookup, history, storage, notify, audit, tx);
        MockMultipartFile file = new MockMultipartFile("files", "file.pdf", "application/pdf", PDF_BYTES);

        assertThrows(RuntimeException.class, () ->
                service.createTicket(1L, 2L, "High", "Subj", "Desc", "alice", null, null, List.of(file), "bob"));
        verify(storage).deleteAll(List.of("2026/compensated.pdf"));
    }

    @Test
    void validationEdgeCases_andExistingBackendReadOnlyRegression() throws Exception {
        HttpClient anon = client();
        HttpClient admin = client();
        login(admin, "test_admin", "pass123");
        HttpClient dev = client();
        login(dev, "test_john", "pass123");

        // ── Existing backend read-only regression smoke checks ───────────────
        assertEquals(401, get(anon, "/api/auth/me").statusCode());
        assertEquals(200, get(dev, "/api/auth/me").statusCode());
        assertEquals(401, get(anon, "/api/users/ae").statusCode());
        assertEquals(200, get(dev, "/api/users/ae").statusCode());
        assertEquals(403, get(dev, "/api/users/dev").statusCode());
        assertEquals(200, get(admin, "/api/users/dev").statusCode());
        assertEquals(401, get(anon, "/api/sessions").statusCode());
        assertEquals(200, get(dev, "/api/sessions").statusCode());
        assertEquals(401, get(anon, "/api/kanban/projects").statusCode());
        assertEquals(200, get(dev, "/api/kanban/projects").statusCode());
        assertEquals(200, get(admin, "/api/kanban/projects").statusCode());
        assertEquals(401, get(anon, "/api/maintenance").statusCode());
        JsonNode maint = mapper.readTree(get(dev, "/api/maintenance").body());
        assertEquals(4, maint.size());
        assertEquals(403, get(dev, "/api/analytics/modules").statusCode());
        assertEquals(200, get(admin, "/api/analytics/modules").statusCode());
        assertEquals(403, get(dev, "/api/analytics/sessions").statusCode());
        assertEquals(200, get(admin, "/api/analytics/sessions").statusCode());

        // ── Creation validation edge cases ───────────────────────────────────
        // Inactive project
        assertEquals(404, postMultipart(dev, "/api/tickets", Map.of(
                "projectId", String.valueOf(inactiveProjectId),
                "modulelistId", String.valueOf(activeModuleId),
                "priority", "High", "subject", "S", "description", "D", "assignedTo", "test_alice"
        ), null, null, null, null).statusCode());

        // Inactive module
        assertEquals(404, postMultipart(dev, "/api/tickets", Map.of(
                "projectId", String.valueOf(activeProjectId),
                "modulelistId", String.valueOf(inactiveModuleId),
                "priority", "High", "subject", "S", "description", "D", "assignedTo", "test_alice"
        ), null, null, null, null).statusCode());

        // Inactive version
        assertEquals(400, postMultipart(dev, "/api/tickets", Map.of(
                "projectId", String.valueOf(activeProjectId),
                "modulelistId", String.valueOf(activeModuleId),
                "versionId", String.valueOf(inactiveVersionId),
                "priority", "High", "subject", "S", "description", "D", "assignedTo", "test_alice"
        ), null, null, null, null).statusCode());

        // Mismatched version from another project
        assertEquals(400, postMultipart(dev, "/api/tickets", Map.of(
                "projectId", String.valueOf(activeProjectId),
                "modulelistId", String.valueOf(activeModuleId),
                "versionId", String.valueOf(otherProjectVersionId),
                "priority", "High", "subject", "S", "description", "D", "assignedTo", "test_alice"
        ), null, null, null, null).statusCode());

        // Unknown developer
        assertEquals(400, postMultipart(dev, "/api/tickets", Map.of(
                "projectId", String.valueOf(activeProjectId),
                "modulelistId", String.valueOf(activeModuleId),
                "priority", "High", "subject", "S", "description", "D", "assignedTo", "ghost_dev"
        ), null, null, null, null).statusCode());

        // Multiline subject, blank description, invalid priority
        assertEquals(400, postMultipart(dev, "/api/tickets", Map.of(
                "projectId", String.valueOf(activeProjectId),
                "modulelistId", String.valueOf(activeModuleId),
                "priority", "High", "subject", "Line1\nLine2", "description", "D", "assignedTo", "test_alice"
        ), null, null, null, null).statusCode());
        assertEquals(400, postMultipart(dev, "/api/tickets", Map.of(
                "projectId", String.valueOf(activeProjectId),
                "modulelistId", String.valueOf(activeModuleId),
                "priority", "High", "subject", "S", "description", "   ", "assignedTo", "test_alice"
        ), null, null, null, null).statusCode());
        assertEquals(400, postMultipart(dev, "/api/tickets", Map.of(
                "projectId", String.valueOf(activeProjectId),
                "modulelistId", String.valueOf(activeModuleId),
                "priority", "Urgent", "subject", "S", "description", "D", "assignedTo", "test_alice"
        ), null, null, null, null).statusCode());

        // Spoofed magic bytes, path traversal, and empty file over HTTP multipart
        assertEquals(400, postMultipart(dev, "/api/tickets", Map.of(
                "projectId", String.valueOf(activeProjectId),
                "modulelistId", String.valueOf(activeModuleId),
                "priority", "Low", "subject", "S", "description", "D", "assignedTo", "test_alice"
        ), "files", "fake.pdf", "application/pdf", "not-a-pdf".getBytes(StandardCharsets.UTF_8)).statusCode());
        assertEquals(400, postMultipart(dev, "/api/tickets", Map.of(
                "projectId", String.valueOf(activeProjectId),
                "modulelistId", String.valueOf(activeModuleId),
                "priority", "Low", "subject", "S", "description", "D", "assignedTo", "test_alice"
        ), "files", "../escape.txt", "text/plain", "hi".getBytes(StandardCharsets.UTF_8)).statusCode());
        assertEquals(400, postMultipart(dev, "/api/tickets", Map.of(
                "projectId", String.valueOf(activeProjectId),
                "modulelistId", String.valueOf(activeModuleId),
                "priority", "Low", "subject", "S", "description", "D", "assignedTo", "test_alice"
        ), "files", "empty.txt", "text/plain", new byte[0]).statusCode());

        // ── Valid tickets for PDF/DOCX preview, versionId null vs omitted, pagination, dates ──
        HttpResponse<String> t1Resp = postMultipart(dev, "/api/tickets", Map.of(
                "projectId", String.valueOf(activeProjectId),
                "modulelistId", String.valueOf(activeModuleId),
                "priority", "Medium",
                "subject", prefix + " PDF ticket",
                "description", "Testing PDF inline preview",
                "assignedTo", "test_john",
                "dueDate", LocalDate.now().plusDays(2).toString()
        ), "files", "doc.pdf", "application/pdf", PDF_BYTES);
        assertEquals(201, t1Resp.statusCode(), t1Resp.body());
        JsonNode t1 = mapper.readTree(t1Resp.body());
        long t1Id = t1.get("ticketId").asLong();
        long pdfAttId = t1.get("attachments").get(0).get("attachmentId").asLong();

        // PDF preview=true -> inline + application/pdf + nosniff
        HttpResponse<byte[]> pdfResp = getBytes(dev, "/api/tickets/" + t1Id + "/attachments/" + pdfAttId + "?preview=true");
        assertEquals(200, pdfResp.statusCode());
        assertTrue(pdfResp.headers().firstValue("Content-Disposition").orElse("").startsWith("inline"));
        assertEquals("application/pdf", pdfResp.headers().firstValue("Content-Type").orElse(""));
        assertEquals("nosniff", pdfResp.headers().firstValue("X-Content-Type-Options").orElse(""));

        // DOCX upload & preview=true -> forced attachment download
        HttpResponse<String> docxUp = postMultipart(dev, "/api/tickets/" + t1Id + "/attachments",
                Map.of(), "file", "spec.docx",
                "application/vnd.openxmlformats-officedocument.wordprocessingml.document", validDocxBytes());
        assertEquals(201, docxUp.statusCode(), docxUp.body());
        long docxAttId = mapper.readTree(docxUp.body()).get(0).get("attachmentId").asLong();
        HttpResponse<byte[]> docxResp = getBytes(dev, "/api/tickets/" + t1Id + "/attachments/" + docxAttId + "?preview=true");
        assertEquals(200, docxResp.statusCode());
        assertTrue(docxResp.headers().firstValue("Content-Disposition").orElse("").startsWith("attachment"));
        assertEquals("nosniff", docxResp.headers().firstValue("X-Content-Type-Options").orElse(""));

        // Mismatched/inactive version rejected on PATCH
        assertEquals(400, patchJson(dev, "/api/tickets/" + t1Id, "{\"versionId\":" + otherProjectVersionId + "}").statusCode());
        assertEquals(400, patchJson(dev, "/api/tickets/" + t1Id, "{\"versionId\":" + inactiveVersionId + "}").statusCode());

        // Set versionId, verify omitted preserves it, explicit null clears it
        assertEquals("v1.2.3", mapper.readTree(patchJson(dev, "/api/tickets/" + t1Id,
                "{\"versionId\":" + activeVersionId + "}").body()).get("versionLabel").asText());
        assertEquals("v1.2.3", mapper.readTree(patchJson(dev, "/api/tickets/" + t1Id,
                "{\"status\":\"In Progress\"}").body()).get("versionLabel").asText());
        assertTrue(mapper.readTree(patchJson(dev, "/api/tickets/" + t1Id,
                "{\"versionId\":null}").body()).get("versionId").isNull());

        // No-op reassignment returns 409
        assertEquals(409, patchJson(dev, "/api/tickets/" + t1Id + "/assignee",
                "{\"assignedTo\":\"test_john\"}").statusCode());

        // Due date validation: past rejected, null clears it
        assertEquals(400, patchJson(dev, "/api/tickets/" + t1Id + "/due-date",
                "{\"dueDate\":\"" + LocalDate.now().minusDays(1) + "\"}").statusCode());
        assertTrue(mapper.readTree(patchJson(dev, "/api/tickets/" + t1Id + "/due-date",
                "{\"dueDate\":null,\"reason\":\"no deadline\"}").body()).get("dueDate").isNull());

        // Second ticket for pagination and date boundaries
        HttpResponse<String> t2Resp = postMultipart(dev, "/api/tickets", Map.of(
                "projectId", String.valueOf(activeProjectId),
                "modulelistId", String.valueOf(activeModuleId),
                "priority", "Low",
                "subject", prefix + " second ticket",
                "description", "Pagination test",
                "assignedTo", "test_alice"
        ), null, null, null, null);
        assertEquals(201, t2Resp.statusCode());

        // Pagination
        JsonNode p0 = mapper.readTree(get(dev, "/api/tickets/created?projectId=" + activeProjectId + "&page=0&size=1").body());
        assertEquals(2, p0.get("filteredCount").asLong());
        assertEquals(2, p0.get("totalPages").asInt());
        assertEquals(1, p0.get("items").size());

        // Inverted date range -> 400
        String tomorrow = LocalDate.now().plusDays(1).toString();
        String today = LocalDate.now().toString();
        assertEquals(400, get(dev, "/api/tickets/created?createdFrom=" + tomorrow + "&createdTo=" + today).statusCode());

        // Day-after boundary exclusion -> 0 rows
        JsonNode future = mapper.readTree(get(dev, "/api/tickets/created?projectId=" + activeProjectId + "&createdFrom=" + tomorrow).body());
        assertEquals(0, future.get("filteredCount").asLong());

        // Ensure creator param cannot expose another user's tickets
        JsonNode spoofScope = mapper.readTree(get(dev, "/api/tickets/created?creator=test_admin").body());
        assertEquals(0, spoofScope.get("filteredCount").asLong());
    }
}
