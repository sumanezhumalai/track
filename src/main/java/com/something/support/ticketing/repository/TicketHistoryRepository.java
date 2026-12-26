package com.something.support.ticketing.repository;

import com.something.support.ticketing.entity.TicketHistory;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.stereotype.Repository;

import java.util.List;

@Repository
public interface TicketHistoryRepository extends JpaRepository<TicketHistory, Long> {

    List<TicketHistory> findAllByTicketIdOrderByCreatedAtDescHistoryIdDesc(Long ticketId);
}
