package com.something.support.ticketing.service;

import org.springframework.http.HttpStatus;

public class TicketApiException extends RuntimeException {

    private final HttpStatus status;
    private final String code;

    public TicketApiException(HttpStatus status, String code, String message) {
        super(message);
        this.status = status;
        this.code = code;
    }

    public HttpStatus getStatus() {
        return status;
    }

    public String getCode() {
        return code;
    }
}
