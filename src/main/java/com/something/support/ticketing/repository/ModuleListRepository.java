package com.something.support.ticketing.repository;

import com.something.support.ticketing.entity.ModuleListItem;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;
import org.springframework.stereotype.Repository;

import java.util.List;
import java.util.Optional;

@Repository
public interface ModuleListRepository extends JpaRepository<ModuleListItem, Long> {

    @Query("SELECT m FROM ModuleListItem m WHERE m.isActive = true ORDER BY LOWER(m.moduleText) ASC")
    List<ModuleListItem> findAllActiveSorted();

    @Query("SELECT m FROM ModuleListItem m ORDER BY LOWER(m.moduleText) ASC")
    List<ModuleListItem> findAllSorted();

    @Query("SELECT m FROM ModuleListItem m WHERE LOWER(m.moduleText) = LOWER(:text)")
    Optional<ModuleListItem> findByModuleTextIgnoreCase(@Param("text") String text);

    @Query("SELECT COUNT(m) > 0 FROM ModuleListItem m WHERE LOWER(m.moduleText) = LOWER(:text)")
    boolean existsByModuleTextIgnoreCase(@Param("text") String text);
}
