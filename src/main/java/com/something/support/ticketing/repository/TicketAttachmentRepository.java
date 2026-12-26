package com.something.support.ticketing.repository;

import com.something.support.ticketing.entity.TicketAttachment;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.stereotype.Repository;

import java.util.Collection;
import java.util.List;
import java.util.Optional;

@Repository
public interface TicketAttachmentRepository extends JpaRepository<TicketAttachment, Long> {

    List<TicketAttachment> findAllByTicketIdOrderByUploadedAtAscAttachmentIdAsc(Long ticketId);

    List<TicketAttachment> findAllByTicketIdInOrderByUploadedAtAscAttachmentIdAsc(Collection<Long> ticketIds);

    Optional<TicketAttachment> findByAttachmentIdAndTicketId(Long attachmentId, Long ticketId);

    @Query("SELECT a.storedFilename FROM TicketAttachment a")
    List<String> findAllStoredFilenames();
}
