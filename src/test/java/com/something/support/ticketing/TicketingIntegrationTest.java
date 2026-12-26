package com.something.support.ticketing;

import com.something.support.ticketing.service.TicketStorageService;
import org.junit.jupiter.api.AfterAll;
import org.junit.jupiter.api.BeforeAll;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.TestInstance;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.web.server.LocalServerPort;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.context.DynamicPropertyRegistry;
import org.springframework.test.context.DynamicPropertySource;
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
import java.util.Comparator;
import java.util.Map;
import java.util.UUID;
import java.util.stream.Stream;

import static org.junit.jupiter.api.Assertions.*;

@SpringBootTest(webEnvironment = SpringBootTest.WebEnvironment.RANDOM_PORT)
@TestInstance(TestInstance.Lifecycle.PER_CLASS)
class TicketingIntegrationTest {

    private static final Path UPLOAD_TEMP_DIR;
    private static final byte[] PNG_BYTES = new byte[]{
            (byte) 0x89, 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A, 0x00, 0x00, 0x00, 0x0D
    };

    static {
        try {
            UPLOAD_TEMP_DIR = Files.createTempDirectory("egssupport-ticketing-test-");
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

    @Autowired
    TicketStorageService storageService;

    private final ObjectMapper mapper = new ObjectMapper();
    private Long initialMaxAuditId;
    private Long tempProjectId;
    private Long tempVersionId;
    private Long tempModuleId;
    private String tempProjectName;
    private String tempModuleName;

    private String base() {
        return "http://localhost:" + port + "/egssupport";
    }

    @BeforeAll
    void captureBaselineAndSeedTempProject() {
        initialMaxAuditId = jdbcTemplate.queryForObject("SELECT COALESCE(MAX(id), 0) FROM core.\"Audits\"", Long.class);
        tempProjectName = "TicketTestProj_" + UUID.randomUUID().toString().substring(0, 8);
        tempModuleName = "TicketTestMod_" + UUID.randomUUID().toString().substring(0, 8);

        tempProjectId = jdbcTemplate.queryForObject(
                "INSERT INTO kanban.project (project_name, description, created_by, created_at, is_active) VALUES (?, 'temp test', 'test_admin', NOW(), TRUE) RETURNING project_id",
                Long.class, tempProjectName
        );
        tempVersionId = jdbcTemplate.queryForObject(
                "INSERT INTO kanban.project_version (project_id, version_number, label, release_notes, created_by, created_at, is_active) VALUES (?, 1, NULL, 'temp', 'test_admin', NOW(), TRUE) RETURNING version_id",
                Long.class, tempProjectId
        );
    }

    @AfterAll
    void cleanupAllTestData() throws Exception {
        // Delete tickets created for temp project or temp module snapshot
        jdbcTemplate.update("DELETE FROM ticketing.ticket WHERE product_name = ? OR module_text = ?",
                tempProjectName, tempModuleName);
        if (tempModuleId != null) {
            jdbcTemplate.update("DELETE FROM ticketing.modulelist WHERE modulelist_id = ?", tempModuleId);
        }
        jdbcTemplate.update("DELETE FROM ticketing.modulelist WHERE \"Moduletext\" = ?", tempModuleName);
        if (tempProjectId != null) {
            jdbcTemplate.update("DELETE FROM kanban.project WHERE project_id = ?", tempProjectId);
        }
        if (initialMaxAuditId != null) {
            jdbcTemplate.update("DELETE FROM core.\"Audits\" WHERE id > ?", initialMaxAuditId);
        }
        // Clean temp upload dir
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

    private HttpClient client() {
        return HttpClient.newBuilder()
                .cookieHandler(new CookieManager(null, CookiePolicy.ACCEPT_ALL))
                .build();
    }

    private void login(HttpClient client, String username, String password) throws Exception {
        String body = mapper.writeValueAsString(Map.of("name", username, "password", password));
        HttpRequest req = HttpRequest.newBuilder()
                .uri(URI.create(base() + "/api/auth/login"))
                .header("Content-Type", "application/json")
                .POST(HttpRequest.BodyPublishers.ofString(body))
                .build();
        HttpResponse<String> resp = client.send(req, HttpResponse.BodyHandlers.ofString());
        assertEquals(200, resp.statusCode(), "Login failed for " + username + ": " + resp.body());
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

    private HttpResponse<String> sendJson(HttpClient client, String method, String path, String json) throws Exception {
        return client.send(HttpRequest.newBuilder()
                .uri(URI.create(base() + path))
                .header("Content-Type", "application/json")
                .method(method, HttpRequest.BodyPublishers.ofString(json))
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
        String boundary = "----EgsBoundary" + UUID.randomUUID();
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
    void fullTicketLifecycle_permissionsAttachmentsSnapshotsAndFilters() throws Exception {
        // 1. Unauthenticated requests return 401
        HttpClient anon = client();
        assertEquals(401, get(anon, "/api/tickets/options").statusCode());
        assertEquals(401, get(anon, "/api/tickets/counts").statusCode());

        // Login as existing test users seeded in devSupport
        HttpClient admin = client();
        login(admin, "test_admin", "pass123");
        HttpClient creator = client();
        login(creator, "test_john", "pass123");
        HttpClient assignee = client();
        login(assignee, "test_alice", "pass123");

        // 2. Module catalog CRUD (Admin-only + duplicate 409)
        assertEquals(403, sendJson(creator, "POST", "/api/tickets/modules",
                mapper.writeValueAsString(Map.of("moduleText", tempModuleName))).statusCode());

        HttpResponse<String> modResp = sendJson(admin, "POST", "/api/tickets/modules",
                mapper.writeValueAsString(Map.of("moduleText", "  " + tempModuleName + "  ")));
        assertEquals(201, modResp.statusCode(), modResp.body());
        tempModuleId = mapper.readTree(modResp.body()).get("modulelistId").asLong();

        assertEquals(409, sendJson(admin, "POST", "/api/tickets/modules",
                mapper.writeValueAsString(Map.of("moduleText", tempModuleName.toLowerCase()))).statusCode());

        // 3. Options endpoint returns active products/modules and safe developer info (no passwordHash)
        HttpResponse<String> optResp = get(creator, "/api/tickets/options");
        assertEquals(200, optResp.statusCode());
        assertFalse(optResp.body().contains("passwordHash"));
        JsonNode options = mapper.readTree(optResp.body());
        assertTrue(options.get("products").size() >= 1);
        assertTrue(options.get("developers").size() >= 3);

        // 4. Versions label fallback (label is NULL -> "v1")
        HttpResponse<String> verResp = get(creator, "/api/tickets/versions?projectId=" + tempProjectId);
        assertEquals(200, verResp.statusCode());
        JsonNode versions = mapper.readTree(verResp.body());
        assertEquals(1, versions.size());
        assertEquals("v1", versions.get(0).get("label").asText());

        // 5. Reject past due date on create
        HttpResponse<String> pastDue = postMultipart(creator, "/api/tickets", Map.of(
                "projectId", String.valueOf(tempProjectId),
                "modulelistId", String.valueOf(tempModuleId),
                "priority", "High",
                "subject", "Past due test",
                "description", "Should fail",
                "assignedTo", "test_alice",
                "dueDate", LocalDate.now().minusDays(1).toString()
        ), null, null, null, null);
        assertEquals(400, pastDue.statusCode());

        // 6. Create ticket with PNG attachment and spoofed server-controlled fields (ignored!)
        String today = LocalDate.now().toString();
        HttpResponse<String> createResp = postMultipart(creator, "/api/tickets", Map.ofEntries(
                Map.entry("projectId", String.valueOf(tempProjectId)),
                Map.entry("modulelistId", String.valueOf(tempModuleId)),
                Map.entry("priority", "High"),
                Map.entry("subject", "Login redirect issue"),
                Map.entry("description", "Detailed multiline\nrepro steps"),
                Map.entry("assignedTo", "test_alice"),
                Map.entry("versionId", String.valueOf(tempVersionId)),
                Map.entry("dueDate", today),
                Map.entry("status", "Closed"),
                Map.entry("createdBy", "test_admin"),
                Map.entry("dbChanged", "true"),
                Map.entry("remarks", "spoofed")
        ), "files", "evidence.png", "image/png", PNG_BYTES);
        assertEquals(201, createResp.statusCode(), createResp.body());
        JsonNode ticket = mapper.readTree(createResp.body());
        long ticketId = ticket.get("ticketId").asLong();
        assertEquals("Open", ticket.get("status").asText());
        assertEquals("test_john", ticket.get("createdBy").asText());
        assertEquals("test_alice", ticket.get("assignedTo").asText());
        assertFalse(ticket.get("dbChanged").asBoolean());
        assertTrue(ticket.get("remarks").isNull());
        assertEquals("v1", ticket.get("versionLabel").asText());
        assertEquals(1, ticket.get("attachments").size());
        long attId = ticket.get("attachments").get(0).get("attachmentId").asLong();

        // 7. Self-assigned ticket counts in both created & assigned views
        HttpResponse<String> selfCreate = postMultipart(creator, "/api/tickets", Map.of(
                "projectId", String.valueOf(tempProjectId),
                "modulelistId", String.valueOf(tempModuleId),
                "priority", "Low",
                "subject", "Self assigned check",
                "description", "Testing counts",
                "assignedTo", "test_john"
        ), null, null, null, null);
        assertEquals(201, selfCreate.statusCode());
        long selfTicketId = mapper.readTree(selfCreate.body()).get("ticketId").asLong();

        JsonNode counts = mapper.readTree(get(creator, "/api/tickets/counts").body());
        assertTrue(counts.get("createdCount").asLong() >= 2);
        assertTrue(counts.get("assignedCount").asLong() >= 1);

        // 8. Attachment preview/download headers & unauthorized access blocked
        assertEquals(403, get(admin, "/api/tickets/" + ticketId + "/attachments/" + attId).statusCode());
        HttpResponse<byte[]> previewResp = getBytes(creator, "/api/tickets/" + ticketId + "/attachments/" + attId + "?preview=true");
        assertEquals(200, previewResp.statusCode());
        assertEquals("nosniff", previewResp.headers().firstValue("X-Content-Type-Options").orElse(""));
        assertTrue(previewResp.headers().firstValue("Content-Disposition").orElse("").startsWith("inline"));
        assertArrayEquals(PNG_BYTES, previewResp.body());

        // 9. Upload TXT attachment and verify preview=true still forces attachment download
        HttpResponse<String> txtUpload = postMultipart(assignee, "/api/tickets/" + ticketId + "/attachments",
                Map.of(), "files", "trace.txt", "text/plain", "line1\nline2".getBytes(StandardCharsets.UTF_8));
        assertEquals(201, txtUpload.statusCode());
        long txtAttId = mapper.readTree(txtUpload.body()).get(0).get("attachmentId").asLong();
        HttpResponse<byte[]> txtResp = getBytes(creator, "/api/tickets/" + ticketId + "/attachments/" + txtAttId + "?preview=true");
        assertEquals(200, txtResp.statusCode());
        assertTrue(txtResp.headers().firstValue("Content-Disposition").orElse("").startsWith("attachment"));
        assertEquals("nosniff", txtResp.headers().firstValue("X-Content-Type-Options").orElse(""));

        // 10. Strict assignee-only work updates: creator & non-assigned Admin get 403
        assertEquals(403, sendJson(creator, "PATCH", "/api/tickets/" + ticketId,
                "{\"status\":\"In Progress\"}").statusCode());
        assertEquals(403, sendJson(admin, "PATCH", "/api/tickets/" + ticketId,
                "{\"status\":\"In Progress\"}").statusCode());

        // Invalid status jump Open -> Resolved returns 409
        assertEquals(409, sendJson(assignee, "PATCH", "/api/tickets/" + ticketId,
                "{\"status\":\"Resolved\"}").statusCode());

        // Valid assignee update + omitted vs explicit null remarks check
        HttpResponse<String> workResp = sendJson(assignee, "PATCH", "/api/tickets/" + ticketId,
                "{\"status\":\"In Progress\",\"dbChanged\":true,\"remarks\":\"investigating\"}");
        assertEquals(200, workResp.statusCode());
        JsonNode updated = mapper.readTree(workResp.body());
        assertEquals("In Progress", updated.get("status").asText());
        assertTrue(updated.get("dbChanged").asBoolean());
        assertEquals("investigating", updated.get("remarks").asText());

        // Omitted remarks preserves existing remarks
        HttpResponse<String> omitRemarks = sendJson(assignee, "PATCH", "/api/tickets/" + ticketId,
                "{\"status\":\"In Review\"}");
        assertEquals(200, omitRemarks.statusCode());
        assertEquals("investigating", mapper.readTree(omitRemarks.body()).get("remarks").asText());

        // Explicit null remarks clears it
        HttpResponse<String> clearRemarks = sendJson(assignee, "PATCH", "/api/tickets/" + ticketId,
                "{\"remarks\":null}");
        assertEquals(200, clearRemarks.statusCode());
        assertTrue(mapper.readTree(clearRemarks.body()).get("remarks").isNull());

        // 11. Controlled reassignment: non-creator non-admin gets 403, Admin requires reason
        assertEquals(403, sendJson(assignee, "PATCH", "/api/tickets/" + ticketId + "/assignee",
                "{\"assignedTo\":\"test_john\",\"reason\":\"passing\"}").statusCode());
        assertEquals(400, sendJson(admin, "PATCH", "/api/tickets/" + ticketId + "/assignee",
                "{\"assignedTo\":\"test_john\"}").statusCode());
        assertEquals(200, sendJson(admin, "PATCH", "/api/tickets/" + ticketId + "/assignee",
                "{\"assignedTo\":\"test_john\",\"reason\":\"rebalance\"}").statusCode());

        // Former assignee immediately loses access
        assertEquals(403, get(assignee, "/api/tickets/" + ticketId).statusCode());
        assertEquals(403, get(assignee, "/api/tickets/" + ticketId + "/attachments/" + attId).statusCode());

        // Reassign back to test_alice by creator
        assertEquals(200, sendJson(creator, "PATCH", "/api/tickets/" + ticketId + "/assignee",
                "{\"assignedTo\":\"test_alice\",\"reason\":\"back to alice\"}").statusCode());

        // 12. Due date endpoint
        assertEquals(403, sendJson(assignee, "PATCH", "/api/tickets/" + ticketId + "/due-date",
                "{\"dueDate\":\"" + LocalDate.now().plusDays(5) + "\"}").statusCode());
        assertEquals(200, sendJson(creator, "PATCH", "/api/tickets/" + ticketId + "/due-date",
                "{\"dueDate\":\"" + LocalDate.now().plusDays(5) + "\",\"reason\":\"extended\"}").statusCode());

        // 13. Full lifecycle: In Review -> In Testing -> Resolved -> Creator Reject -> Reopened -> In Progress -> Resolved -> Creator Accept -> Closed -> Admin Reopen
        assertEquals(200, sendJson(assignee, "PATCH", "/api/tickets/" + ticketId, "{\"status\":\"In Testing\"}").statusCode());
        assertEquals(200, sendJson(assignee, "POST", "/api/tickets/" + ticketId + "/resolve", "{\"comment\":\"fixed\"}").statusCode());
        assertEquals(403, sendJson(assignee, "POST", "/api/tickets/" + ticketId + "/confirm", "{\"decision\":\"accept\"}").statusCode());
        assertEquals(200, sendJson(creator, "POST", "/api/tickets/" + ticketId + "/confirm", "{\"decision\":\"reject\",\"comment\":\"still broken\"}").statusCode());
        assertEquals(200, sendJson(assignee, "PATCH", "/api/tickets/" + ticketId, "{\"status\":\"In Progress\"}").statusCode());
        assertEquals(200, sendJson(assignee, "POST", "/api/tickets/" + ticketId + "/resolve", "{\"comment\":\"fixed again\"}").statusCode());
        assertEquals(200, sendJson(creator, "POST", "/api/tickets/" + ticketId + "/confirm", "{\"decision\":\"accept\",\"comment\":\"verified\"}").statusCode());

        // Closed is terminal for normal users and requires Admin + mandatory reason
        assertEquals(409, sendJson(assignee, "PATCH", "/api/tickets/" + ticketId, "{\"remarks\":\"nope\"}").statusCode());
        assertEquals(403, sendJson(creator, "POST", "/api/tickets/" + ticketId + "/reopen", "{\"reason\":\"please\"}").statusCode());
        assertEquals(400, sendJson(admin, "POST", "/api/tickets/" + ticketId + "/reopen", "{\"reason\":\"  \"}").statusCode());
        assertEquals(200, sendJson(admin, "POST", "/api/tickets/" + ticketId + "/reopen", "{\"reason\":\"regression found\"}").statusCode());

        // 14. Missing physical file returns 404 ATTACHMENT_FILE_MISSING & shows in reconciliation
        String storedKey = jdbcTemplate.queryForObject(
                "SELECT stored_filename FROM ticketing.ticket_attachment WHERE attachment_id = ?",
                String.class, attId);
        Files.deleteIfExists(storageService.resolveSafe(storedKey));

        HttpResponse<String> missingResp = get(creator, "/api/tickets/" + ticketId + "/attachments/" + attId);
        assertEquals(404, missingResp.statusCode());
        JsonNode missingJson = mapper.readTree(missingResp.body());
        assertEquals("ATTACHMENT_FILE_MISSING", missingJson.get("code").asText());
        assertFalse(missingResp.body().contains(UPLOAD_TEMP_DIR.toString()));

        assertEquals(403, get(creator, "/api/tickets/attachments/reconcile").statusCode());
        JsonNode recon = mapper.readTree(get(admin, "/api/tickets/attachments/reconcile").body());
        assertTrue(recon.get("missingFiles").toString().contains(storedKey));

        // 15. Server-side filters & inclusive date boundary
        String filterUrl = "/api/tickets/created?projectId=" + tempProjectId
                + "&status=Reopened&priority=High&versionLabel=v1&search=redirect"
                + "&createdFrom=" + today + "&createdTo=" + today + "&page=0&size=10";
        JsonNode filtered = mapper.readTree(get(creator, filterUrl).body());
        assertEquals(1, filtered.get("filteredCount").asLong());
        assertEquals(ticketId, filtered.get("items").get(0).get("ticketId").asLong());

        // 16. History recorded all mutations
        JsonNode history = mapper.readTree(get(creator, "/api/tickets/" + ticketId + "/history").body());
        assertTrue(history.size() >= 10);

        // 17. Master-record deletion (module, project, version) succeeds via ON DELETE SET NULL & preserves snapshots
        assertEquals(204, sendJson(admin, "DELETE", "/api/tickets/modules/" + tempModuleId, "").statusCode());
        tempModuleId = null;
        jdbcTemplate.update("DELETE FROM kanban.project WHERE project_id = ?", tempProjectId);
        tempProjectId = null;

        JsonNode afterDeletes = mapper.readTree(get(creator, "/api/tickets/" + ticketId).body());
        assertTrue(afterDeletes.get("projectId").isNull());
        assertTrue(afterDeletes.get("modulelistId").isNull());
        assertTrue(afterDeletes.get("versionId").isNull());
        assertEquals(tempProjectName, afterDeletes.get("productName").asText());
        assertEquals(tempModuleName, afterDeletes.get("moduleText").asText());
        assertEquals("v1", afterDeletes.get("versionLabel").asText());

        // Sanity check self-assigned ticket still accessible
        assertEquals(200, get(creator, "/api/tickets/" + selfTicketId).statusCode());
    }
}
