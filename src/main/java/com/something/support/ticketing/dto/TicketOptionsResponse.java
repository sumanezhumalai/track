package com.something.support.ticketing.dto;

import java.util.List;

public record TicketOptionsResponse(
        List<ProductOption> products,
        List<ModuleListItemResponse> modules,
        List<DeveloperOption> developers
) {
    public record ProductOption(Long projectId, String projectName) {
    }

    public record DeveloperOption(String devName, String role, String team) {
    }
}
