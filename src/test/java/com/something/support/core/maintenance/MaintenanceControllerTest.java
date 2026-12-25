package com.something.support.core.maintenance;

import com.something.support.identity.entity.DevSupport;
import com.something.support.identity.repository.DevSupportRepository;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.web.server.LocalServerPort;
import org.springframework.security.crypto.password.PasswordEncoder;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.ObjectMapper;

import java.net.CookieManager;
import java.net.CookiePolicy;
import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.util.Map;

import static org.junit.jupiter.api.Assertions.*;

@SpringBootTest(webEnvironment = SpringBootTest.WebEnvironment.RANDOM_PORT)
class MaintenanceControllerTest {

    private static final String DEFAULT_KANBAN_MSG = "Features & Modules is temporarily under maintenance.";

    @LocalServerPort
    int port;

    @Autowired
    DevSupportRepository devRepo;

    @Autowired
    PasswordEncoder encoder;

    @Autowired
    MaintenanceService maintenanceService;

    private final ObjectMapper mapper = new ObjectMapper();

    private String base() {
        return "http://localhost:" + port + "/egssupport";
    }

    @BeforeEach
    void seedUsers() {
        if (devRepo.findByDevName("test_admin").isEmpty()) {
            devRepo.save(DevSupport.builder()
                    .devName("test_admin")
                    .type("admin")
                    .role("Admin")
                    .team("DevSupport")
                    .passwordHash(encoder.encode("pass123"))
                    .passwordOnboard(true)
                    .build());
        }
        if (devRepo.findByDevName("test_john").isEmpty()) {
            devRepo.save(DevSupport.builder()
                    .devName("test_john")
                    .type("dev")
                    .role("Dev")
                    .team("DevSupport")
                    .passwordHash(encoder.encode("pass123"))
                    .passwordOnboard(true)
                    .build());
        }
    }

    @AfterEach
    void resetKanbanMaintenance() {
        maintenanceService.updateStatus(
                "kanban",
                new com.something.support.core.maintenance.dto.MaintenanceUpdateRequest(false, DEFAULT_KANBAN_MSG),
                "test_cleanup"
        );
    }

    private HttpClient createClient() {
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
        assertEquals(200, resp.statusCode(), "Login failed: " + resp.body());
    }

    private HttpResponse<String> get(HttpClient client, String path) throws Exception {
        HttpRequest req = HttpRequest.newBuilder()
                .uri(URI.create(base() + path))
                .GET()
                .build();
        return client.send(req, HttpResponse.BodyHandlers.ofString());
    }

    private HttpResponse<String> put(HttpClient client, String path, String json) throws Exception {
        HttpRequest req = HttpRequest.newBuilder()
                .uri(URI.create(base() + path))
                .header("Content-Type", "application/json")
                .PUT(HttpRequest.BodyPublishers.ofString(json))
                .build();
        return client.send(req, HttpResponse.BodyHandlers.ofString());
    }

    @Test
    void unauthenticated_getMaintenance_returns401() throws Exception {
        HttpClient client = createClient();
        assertEquals(401, get(client, "/api/maintenance").statusCode());
    }

    @Test
    void unauthenticated_kanbanDuringMaintenance_returns401_not503() throws Exception {
        HttpClient admin = createClient();
        login(admin, "test_admin", "pass123");
        assertEquals(200, put(admin, "/api/admin/maintenance/kanban",
                "{\"enabled\":true,\"message\":\"Upgrading board\"}").statusCode());

        HttpClient anon = createClient();
        assertEquals(401, get(anon, "/api/kanban/projects").statusCode());
    }

    @Test
    void devUser_canReadMaintenance_butCannotToggle() throws Exception {
        HttpClient dev = createClient();
        login(dev, "test_john", "pass123");

        HttpResponse<String> listResp = get(dev, "/api/maintenance");
        assertEquals(200, listResp.statusCode());
        JsonNode list = mapper.readTree(listResp.body());
        assertEquals(4, list.size());

        HttpResponse<String> putResp = put(dev, "/api/admin/maintenance/kanban", "{\"enabled\":true}");
        assertEquals(403, putResp.statusCode());
    }

    @Test
    void admin_toggleKanbanOn_blocksOnlyKanban_andRestoreWorks() throws Exception {
        HttpClient admin = createClient();
        login(admin, "test_admin", "pass123");

        HttpResponse<String> enableResp = put(admin, "/api/admin/maintenance/kanban",
                "{\"enabled\":true,\"message\":\"Upgrading board\"}");
        assertEquals(200, enableResp.statusCode());
        JsonNode enabledJson = mapper.readTree(enableResp.body());
        assertTrue(enabledJson.get("enabled").asBoolean());
        assertEquals("Upgrading board", enabledJson.get("message").asText());

        HttpResponse<String> kanbanBlocked = get(admin, "/api/kanban/projects");
        assertEquals(503, kanbanBlocked.statusCode());
        JsonNode blockedJson = mapper.readTree(kanbanBlocked.body());
        assertEquals("kanban", blockedJson.get("service").asText());
        assertTrue(blockedJson.get("maintenance").asBoolean());
        assertEquals("Upgrading board", blockedJson.get("message").asText());

        assertEquals(200, get(admin, "/api/auth/me").statusCode());
        assertEquals(200, get(admin, "/api/sessions").statusCode());
        assertEquals(200, get(admin, "/api/users/ae").statusCode());

        HttpResponse<String> disableResp = put(admin, "/api/admin/maintenance/kanban", "{\"enabled\":false}");
        assertEquals(200, disableResp.statusCode());
        assertEquals(200, get(admin, "/api/kanban/projects").statusCode());
    }

    @Test
    void admin_unknownServiceKey_returns404() throws Exception {
        HttpClient admin = createClient();
        login(admin, "test_admin", "pass123");

        assertEquals(404, put(admin, "/api/admin/maintenance/nonexistent", "{\"enabled\":true}").statusCode());
    }

    @Test
    void admin_missingEnabledField_returns400() throws Exception {
        HttpClient admin = createClient();
        login(admin, "test_admin", "pass123");

        assertEquals(400, put(admin, "/api/admin/maintenance/kanban", "{\"message\":\"No flag\"}").statusCode());
    }
}
