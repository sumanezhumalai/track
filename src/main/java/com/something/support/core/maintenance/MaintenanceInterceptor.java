package com.something.support.core.maintenance;

import com.something.support.core.maintenance.dto.MaintenanceStatusResponse;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import lombok.RequiredArgsConstructor;
import org.springframework.http.MediaType;
import org.springframework.stereotype.Component;
import org.springframework.web.servlet.HandlerInterceptor;
import org.springframework.web.servlet.HandlerMapping;
import tools.jackson.databind.ObjectMapper;

import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Optional;

@Component
@RequiredArgsConstructor
public class MaintenanceInterceptor implements HandlerInterceptor {

    private record RouteRule(String prefix, String serviceKey) {
    }

    private static final List<RouteRule> ROUTES = List.of(
            new RouteRule("/api/users", "users"),
            new RouteRule("/api/sessions", "sessions"),
            new RouteRule("/api/kanban", "kanban"),
            new RouteRule("/api/analytics", "analytics"),
            new RouteRule("/api/tickets", "tickets")
    );

    private final MaintenanceService maintenanceService;
    private final ObjectMapper objectMapper;

    static Optional<String> resolveServiceKey(String uri, String contextPath) {
        String path = uri == null ? "" : uri;
        if (contextPath != null && !contextPath.isEmpty()
                && (path.equals(contextPath) || path.startsWith(contextPath + "/"))) {
            path = path.substring(contextPath.length());
        }
        for (RouteRule rule : ROUTES) {
            if (path.equals(rule.prefix()) || path.startsWith(rule.prefix() + "/")) {
                return Optional.of(rule.serviceKey());
            }
        }
        return Optional.empty();
    }

    @Override
    public boolean preHandle(HttpServletRequest request, HttpServletResponse response, Object handler) throws IOException {
        Object normalized = request.getAttribute(HandlerMapping.PATH_WITHIN_HANDLER_MAPPING_ATTRIBUTE);
        Optional<String> serviceKeyOpt = (normalized instanceof String normalizedPath && !normalizedPath.isEmpty())
                ? resolveServiceKey(normalizedPath, "")
                : resolveServiceKey(request.getRequestURI(), request.getContextPath());
        if (serviceKeyOpt.isEmpty()) {
            return true;
        }

        String serviceKey = serviceKeyOpt.get();
        boolean enabled = maintenanceService.getStatus(serviceKey)
                .map(MaintenanceStatusResponse::enabled)
                .orElse(false);

        if (!enabled) {
            return true;
        }

        Map<String, Object> body = new LinkedHashMap<>();
        body.put("service", serviceKey);
        body.put("maintenance", true);
        body.put("message", maintenanceService.getEffectiveMessage(serviceKey));

        response.setStatus(HttpServletResponse.SC_SERVICE_UNAVAILABLE);
        response.setContentType(MediaType.APPLICATION_JSON_VALUE);
        response.setCharacterEncoding(StandardCharsets.UTF_8.name());
        response.getWriter().write(objectMapper.writeValueAsString(body));
        return false;
    }
}
