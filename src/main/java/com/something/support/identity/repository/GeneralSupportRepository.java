package com.something.support.identity.repository;

import com.something.support.identity.entity.GeneralSupport;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.stereotype.Repository;

@Repository
public interface GeneralSupportRepository extends JpaRepository<GeneralSupport, Long> {
}
