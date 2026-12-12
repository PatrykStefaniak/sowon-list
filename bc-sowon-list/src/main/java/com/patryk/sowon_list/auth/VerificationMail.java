package com.patryk.sowon_list.auth;

import java.net.URI;
import java.util.concurrent.Executor;
import java.util.concurrent.RejectedExecutionException;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Qualifier;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.mail.MailException;
import org.springframework.mail.SimpleMailMessage;
import org.springframework.mail.javamail.JavaMailSender;
import org.springframework.stereotype.Component;
import org.springframework.web.util.UriComponentsBuilder;

@Component
class VerificationMail {
    private static final Logger log = LoggerFactory.getLogger(VerificationMail.class);

    private final JavaMailSender mailSender;
    private final Executor executor;
    private final URI verificationUrl;
    private final String from;

    VerificationMail(JavaMailSender mailSender, @Qualifier("authMailExecutor") Executor executor,
            @Value("${sowon.auth.verification-url}") URI verificationUrl,
            @Value("${sowon.auth.mail-from}") String from) {
        this.mailSender = mailSender;
        this.executor = executor;
        this.verificationUrl = verificationUrl;
        this.from = from;
    }

    void send(String email, String token) {
        try {
            executor.execute(() -> sendMessage(email, token));
        } catch (RejectedExecutionException exception) {
            log.warn("Signup verification email was not queued: the mail executor is full or shutting down");
        }
    }

    private void sendMessage(String email, String token) {
        // The fragment is not sent in the initial HTTP request for the verification page.
        String link = UriComponentsBuilder.fromUri(verificationUrl).fragment("token=" + token)
                .build(true).toUriString();
        var message = new SimpleMailMessage();
        message.setFrom(from);
        message.setTo(email);
        message.setSubject("Confirm your SowonList signup");
        message.setText("""
                Open this link and sign in with the password you chose to confirm your SowonList account:

                %s

                If you did not sign up for SowonList, you can ignore this message.
                """.formatted(link));
        try {
            mailSender.send(message);
        } catch (MailException exception) {
            // SMTP exceptions may include the recipient or message contents. Don't log them.
            log.warn("Could not send signup verification email ({})", exception.getClass().getSimpleName());
        }
    }
}
