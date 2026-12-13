package com.patryk.sowon_list.cheapshark;

import java.time.Instant;

import org.springframework.http.HttpHeaders;
import org.springframework.http.ProblemDetail;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.ExceptionHandler;
import org.springframework.web.bind.annotation.RestControllerAdvice;

import com.patryk.sowon_list.cheapshark.CheapSharkClient.UnavailableException;

@RestControllerAdvice
class CheapSharkErrors {
    @ExceptionHandler(UnavailableException.class)
    ResponseEntity<ProblemDetail> cheapSharkUnavailable(UnavailableException failure) {
        var response = ResponseEntity.status(failure.status());
        Long retryAfter = failure.retryAfterSeconds(Instant.now());
        if (retryAfter != null) {
            response.header(HttpHeaders.RETRY_AFTER, retryAfter.toString());
        }
        return response.body(ProblemDetail.forStatusAndDetail(failure.status(), failure.getMessage()));
    }
}
