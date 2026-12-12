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
class AccountMail {
    private static final Logger log = LoggerFactory.getLogger(AccountMail.class);

    private final JavaMailSender mailSender;
    private final Executor executor;
    private final URI verificationUrl;
    private final URI recoveryUrl;
    private final String from;

    AccountMail(JavaMailSender mailSender, @Qualifier("authMailExecutor") Executor executor,
            @Value("${sowon.auth.verification-url}") URI verificationUrl,
            @Value("${sowon.auth.recovery-url}") URI recoveryUrl,
            @Value("${sowon.auth.mail-from}") String from) {
        this.mailSender = mailSender;
        this.executor = executor;
        this.verificationUrl = verificationUrl;
        this.recoveryUrl = recoveryUrl;
        this.from = from;
    }

    void verification(String email, String token) {
        send(email, "Confirm your SowonList signup", """
                Open this link and sign in with the password you chose to confirm your SowonList account:

                %s

                If you did not sign up for SowonList, you can ignore this message.
                """.formatted(link(verificationUrl, token)));
    }

    void recovery(String email, String token) {
        send(email, "Reset your SowonList password", """
                Open this link to choose a new password for SowonList:

                %s

                If you did not request a password reset, you can ignore this message.
                """.formatted(link(recoveryUrl, token)));
    }

    void passwordChanged(String email) {
        send(email, "Your SowonList password changed", """
                Your SowonList password was changed. You can now sign in with the new password.

                If you did not make this change, request a new password reset from SowonList.
                """);
    }

    private void send(String email, String subject, String body) {
        var message = new SimpleMailMessage();
        message.setFrom(from);
        message.setTo(email);
        message.setSubject(subject);
        message.setText(body);
        try {
            executor.execute(() -> sendMessage(message));
        } catch (RejectedExecutionException exception) {
            log.warn("Account email was not queued: the mail executor is full or shutting down");
        }
    }

    private static String link(URI page, String token) {
        // The fragment is not sent in the initial HTTP request for the verification page.
        return UriComponentsBuilder.fromUri(page).fragment("token=" + token)
                .build(true).toUriString();
    }

    private void sendMessage(SimpleMailMessage message) {
        try {
            mailSender.send(message);
        } catch (MailException exception) {
            // SMTP exceptions may include the recipient or message contents. Don't log them.
            log.warn("Could not send account email ({})", exception.getClass().getSimpleName());
        }
    }
}
