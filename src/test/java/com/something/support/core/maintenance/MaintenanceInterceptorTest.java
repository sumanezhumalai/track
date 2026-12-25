package com.something.support.core.maintenance;

import com.something.support.core.maintenance.dto.MaintenanceStatusResponse;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.mock.web.MockHttpServletRequest;
import org.springframework.mock.web.MockHttpServletResponse;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.ObjectMapper;

import java.time.LocalDateTime;
import java.util.Optional;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.Mockito.*;

@ExtendWith(MockitoExtension.class)
class MaintenanceInterceptorTest {

    @Mock
    MaintenanceService maintenanceService;

    private final ObjectMapper objectMapper = new ObjectMapper();

    @Test
    void resolveServiceKey_mapsKnownPrefixesWithAndWithoutContextPath() {
        assertEquals(Optional.of("users"), MaintenanceInterceptor.resolveServiceKey("/api/users", ""));
        assertEquals(Optional.of("users"), MaintenanceInterceptor.resolveServiceKey("/api/users/ae", ""));
        assertEquals(Optional.of("kanban"), MaintenanceInterceptor.resolveServiceKey("/egssupport/api/kanban/projects/1/board", "/egssupport"));
        assertEquals(Optional.of("sessions"), MaintenanceInterceptor.resolveServiceKey("/egssupport/api/sessions", "/egssupport"));
        assertEquals(Optional.of("analytics"), MaintenanceInterceptor.resolveServiceKey("/api/analytics/modules", ""));
        assertEquals(Optional.empty(), MaintenanceInterceptor.resolveServiceKey("/api/users-extra", ""));
        assertEquals(Optional.empty(), MaintenanceInterceptor.resolveServiceKey("/egssupport/index.html", "/egssupport"));
        assertEquals(Optional.empty(), MaintenanceInterceptor.resolveServiceKey("/egssupport-other/api/users", "/egssupport"));
    }

    @Test
    void preHandle_usesNormalizedHandlerMappingPathWhenPresent() throws Exception {
        MaintenanceInterceptor interceptor = new MaintenanceInterceptor(maintenanceService, objectMapper);
        when(maintenanceService.getStatus("users")).thenReturn(Optional.of(
                new MaintenanceStatusResponse("users", true, "Users down", "admin", LocalDateTime.now())
        ));
        when(maintenanceService.getEffectiveMessage("users")).thenReturn("Users down");

        MockHttpServletRequest req = new MockHttpServletRequest("GET", "/egssupport/api/users;v=1/ae");
        req.setContextPath("/egssupport");
        req.setAttribute(org.springframework.web.servlet.HandlerMapping.PATH_WITHIN_HANDLER_MAPPING_ATTRIBUTE, "/api/users/ae");
        MockHttpServletResponse res = new MockHttpServletResponse();

        assertFalse(interceptor.preHandle(req, res, new Object()));
        assertEquals(503, res.getStatus());
    }

    @Test
    void preHandle_exemptRoutes_neverBlocked() throws Exception {
        MaintenanceInterceptor interceptor = new MaintenanceInterceptor(maintenanceService, objectMapper);

        for (String uri : new String[]{"/egssupport/api/auth/login", "/egssupport/api/maintenance", "/egssupport/api/admin/maintenance/kanban"}) {
            MockHttpServletRequest req = new MockHttpServletRequest("GET", uri);
            req.setContextPath("/egssupport");
            MockHttpServletResponse res = new MockHttpServletResponse();

            assertTrue(interceptor.preHandle(req, res, new Object()));
        }
        verifyNoInteractions(maintenanceService);
    }

    @Test
    void preHandle_enabledService_returns503ValidJsonWithSpecialChars() throws Exception {
        MaintenanceInterceptor interceptor = new MaintenanceInterceptor(maintenanceService, objectMapper);
        String trickyMessage = "We'll be \"back\" soon\\ish";

        when(maintenanceService.getStatus("kanban")).thenReturn(Optional.of(
                new MaintenanceStatusResponse("kanban", true, trickyMessage, "admin", LocalDateTime.now())
        ));
        when(maintenanceService.getEffectiveMessage("kanban")).thenReturn(trickyMessage);

        MockHttpServletRequest req = new MockHttpServletRequest("GET", "/egssupport/api/kanban/projects");
        req.setContextPath("/egssupport");
        MockHttpServletResponse res = new MockHttpServletResponse();

        boolean allowed = interceptor.preHandle(req, res, new Object());

        assertFalse(allowed);
        assertEquals(503, res.getStatus());
        assertTrue(res.getContentType().startsWith("application/json"));

        JsonNode json = objectMapper.readTree(res.getContentAsString());
        assertEquals("kanban", json.get("service").asText());
        assertTrue(json.get("maintenance").asBoolean());
        assertEquals(trickyMessage, json.get("message").asText());
    }

    @Test
    void preHandle_disabledService_allowsRequest() throws Exception {
        MaintenanceInterceptor interceptor = new MaintenanceInterceptor(maintenanceService, objectMapper);
        when(maintenanceService.getStatus("sessions")).thenReturn(Optional.of(
                new MaintenanceStatusResponse("sessions", false, "msg", "system", LocalDateTime.now())
        ));

        MockHttpServletRequest req = new MockHttpServletRequest("GET", "/egssupport/api/sessions");
        req.setContextPath("/egssupport");
        MockHttpServletResponse res = new MockHttpServletResponse();

        assertTrue(interceptor.preHandle(req, res, new Object()));
        assertEquals(200, res.getStatus());
    }

    @Test
    void preHandle_blankMessage_usesDefaultMessage() throws Exception {
        MaintenanceInterceptor interceptor = new MaintenanceInterceptor(maintenanceService, objectMapper);
        when(maintenanceService.getStatus("kanban")).thenReturn(Optional.of(
                new MaintenanceStatusResponse("kanban", true, "   ", "admin", LocalDateTime.now())
        ));
        when(maintenanceService.getEffectiveMessage("kanban"))
                .thenReturn("kanban service is temporarily under maintenance.");

        MockHttpServletRequest req = new MockHttpServletRequest("GET", "/api/kanban/projects");
        MockHttpServletResponse res = new MockHttpServletResponse();

        assertFalse(interceptor.preHandle(req, res, new Object()));
        assertEquals(503, res.getStatus());
        JsonNode json = objectMapper.readTree(res.getContentAsString());
        assertEquals("kanban service is temporarily under maintenance.", json.get("message").asText());
    }
}
