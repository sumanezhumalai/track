package com.something.support.ticketing.service;

import com.something.support.ticketing.dto.TicketOptionsResponse;
import com.something.support.ticketing.dto.TicketVersionOptionResponse;
import lombok.RequiredArgsConstructor;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;

import java.util.*;
import java.util.stream.Collectors;

/**
 * Read-only lookup service for existing master tables outside the ticketing module.
 * Uses JdbcTemplate directly so the ticketing package never imports identity or kanban
 * repositories/entities and never exposes sensitive columns such as password_hash.
 */
@Service
@RequiredArgsConstructor
public class TicketReferenceLookupService {

    private final JdbcTemplate jdbcTemplate;

    public List<TicketOptionsResponse.ProductOption> findAllActiveProducts() {
        return jdbcTemplate.query(
                """
                SELECT project_id, project_name
                FROM kanban.project
                WHERE is_active = TRUE
                ORDER BY LOWER(project_name) ASC, project_id ASC
                """,
                (rs, rowNum) -> new TicketOptionsResponse.ProductOption(
                        rs.getLong("project_id"),
                        rs.getString("project_name")
                )
        );
    }

    public Optional<TicketOptionsResponse.ProductOption> findActiveProductById(Long projectId) {
        List<TicketOptionsResponse.ProductOption> rows = jdbcTemplate.query(
                """
                SELECT project_id, project_name
                FROM kanban.project
                WHERE project_id = ? AND is_active = TRUE
                """,
                (rs, rowNum) -> new TicketOptionsResponse.ProductOption(
                        rs.getLong("project_id"),
                        rs.getString("project_name")
                ),
                projectId
        );
        return rows.stream().findFirst();
    }

    public boolean projectExists(Long projectId) {
        Integer count = jdbcTemplate.queryForObject(
                "SELECT COUNT(*) FROM kanban.project WHERE project_id = ?",
                Integer.class,
                projectId
        );
        return count != null && count > 0;
    }

    public List<TicketOptionsResponse.DeveloperOption> findAllDevelopers() {
        return jdbcTemplate.query(
                """
                SELECT dev_name, role, team
                FROM identity."devSupport"
                ORDER BY LOWER(dev_name) ASC
                """,
                (rs, rowNum) -> new TicketOptionsResponse.DeveloperOption(
                        rs.getString("dev_name"),
                        rs.getString("role"),
                        rs.getString("team")
                )
        );
    }

    public Optional<TicketOptionsResponse.DeveloperOption> findDeveloperByName(String devName) {
        List<TicketOptionsResponse.DeveloperOption> rows = jdbcTemplate.query(
                """
                SELECT dev_name, role, team
                FROM identity."devSupport"
                WHERE dev_name = ?
                """,
                (rs, rowNum) -> new TicketOptionsResponse.DeveloperOption(
                        rs.getString("dev_name"),
                        rs.getString("role"),
                        rs.getString("team")
                ),
                devName
        );
        return rows.stream().findFirst();
    }

    public List<TicketVersionOptionResponse> findActiveVersionsByProjectId(Long projectId) {
        return jdbcTemplate.query(
                """
                SELECT version_id,
                       project_id,
                       version_number,
                       COALESCE(NULLIF(TRIM(label), ''), 'v' || version_number) AS display_label
                FROM kanban.project_version
                WHERE project_id = ? AND is_active = TRUE
                ORDER BY version_number DESC
                """,
                (rs, rowNum) -> new TicketVersionOptionResponse(
                        rs.getLong("version_id"),
                        rs.getLong("project_id"),
                        rs.getInt("version_number"),
                        rs.getString("display_label")
                ),
                projectId
        );
    }

    public Optional<TicketVersionOptionResponse> findActiveVersionByIdAndProjectId(Long versionId, Long projectId) {
        List<TicketVersionOptionResponse> rows = jdbcTemplate.query(
                """
                SELECT version_id,
                       project_id,
                       version_number,
                       COALESCE(NULLIF(TRIM(label), ''), 'v' || version_number) AS display_label
                FROM kanban.project_version
                WHERE version_id = ? AND project_id = ? AND is_active = TRUE
                """,
                (rs, rowNum) -> new TicketVersionOptionResponse(
                        rs.getLong("version_id"),
                        rs.getLong("project_id"),
                        rs.getInt("version_number"),
                        rs.getString("display_label")
                ),
                versionId,
                projectId
        );
        return rows.stream().findFirst();
    }

    public Map<Long, String> findProjectNamesByIds(Collection<Long> ids) {
        Set<Long> clean = cleanIds(ids);
        if (clean.isEmpty()) {
            return Map.of();
        }
        String placeholders = placeholders(clean.size());
        Map<Long, String> result = new HashMap<>();
        jdbcTemplate.query(
                "SELECT project_id, project_name FROM kanban.project WHERE project_id IN (" + placeholders + ")",
                rs -> {
                    result.put(rs.getLong("project_id"), rs.getString("project_name"));
                },
                clean.toArray()
        );
        return result;
    }

    public Map<Long, String> findVersionLabelsByIds(Collection<Long> ids) {
        Set<Long> clean = cleanIds(ids);
        if (clean.isEmpty()) {
            return Map.of();
        }
        String placeholders = placeholders(clean.size());
        Map<Long, String> result = new HashMap<>();
        jdbcTemplate.query(
                """
                SELECT version_id,
                       COALESCE(NULLIF(TRIM(label), ''), 'v' || version_number) AS display_label
                FROM kanban.project_version
                WHERE version_id IN (""" + placeholders + ")",
                rs -> {
                    result.put(rs.getLong("version_id"), rs.getString("display_label"));
                },
                clean.toArray()
        );
        return result;
    }

    private Set<Long> cleanIds(Collection<Long> ids) {
        if (ids == null || ids.isEmpty()) {
            return Set.of();
        }
        return ids.stream().filter(Objects::nonNull).collect(Collectors.toSet());
    }

    private String placeholders(int count) {
        return String.join(",", Collections.nCopies(count, "?"));
    }
}
