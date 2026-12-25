package com.something.support.identity.repository;

import com.something.support.identity.entity.DevSupport;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.stereotype.Repository;

import java.util.Optional;

@Repository
public interface DevSupportRepository extends JpaRepository<DevSupport, Long> {
    Optional<DevSupport> findByDevName(String devName);
}
