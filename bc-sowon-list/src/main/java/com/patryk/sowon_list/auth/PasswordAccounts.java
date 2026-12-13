package com.patryk.sowon_list.auth;

import java.io.Serializable;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.security.Principal;
import java.security.SecureRandom;
import java.time.Duration;
import java.time.OffsetDateTime;
import java.time.ZoneOffset;
import java.util.ArrayList;
import java.util.Base64;
import java.util.HexFormat;
import java.util.List;
import java.util.Optional;
import java.util.concurrent.TimeUnit;
import java.util.function.Function;

import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.stereotype.Service;
import org.springframework.transaction.support.TransactionTemplate;

@Service
public class PasswordAccounts {
    private static final String VERIFICATION = "signup_verification";
    private static final String RECOVERY = "password_reset";
    private static final List<Duration> RESEND_DELAYS = List.of(
            Duration.ofMinutes(1), Duration.ofMinutes(5), Duration.ofMinutes(15), Duration.ofHours(1));

    private final AuthRepository accounts;
    private final TransactionTemplate transactions;
    private final PasswordEncoder passwords;
    private final AccountMail mail;
    private final SecureRandom random = new SecureRandom();
    private final String dummyPasswordHash;

    PasswordAccounts(AuthRepository accounts, TransactionTemplate transactions, PasswordEncoder passwords,
            AccountMail mail) {
        this.accounts = accounts;
        this.transactions = transactions;
        this.passwords = passwords;
        this.mail = mail;
        this.dummyPasswordHash = passwords.encode(newToken());
    }

    boolean allowRequest(String action, String address) {
        return accounts.allowRequest(action, address, now());
    }

    long register(String email, String password, String sessionId, boolean allowed) {
        // The work for an existing address is the same as for a new one; SMTP never
        // runs on the request thread.
        String passwordHash = allowed ? passwords.encode(password) : null;
        return requestEmail(email, sessionId, VERIFICATION, allowed, now -> {
            if (accounts.accountExists(email)) {
                return null;
            }
            long signupId = accounts.createPendingSignup(email, passwordHash, now.plusDays(1));
            return issueVerification(signupId);
        });
    }

    long resend(String email, String sessionId, boolean allowed) {
        return requestEmail(email, sessionId, VERIFICATION, allowed, now -> {
            if (accounts.accountExists(email)) {
                return null;
            }
            return accounts.latestPendingSignup(email, now)
                    .map(this::issueVerification).orElse(null);
        });
    }

    long requestRecovery(String email, String sessionId, boolean allowed) {
        return requestEmail(email, sessionId, RECOVERY, allowed, now -> {
            var user = accounts.findVerifiedAccount(email);
            if (user.isPresent()) {
                return issueRecovery(user.get().id(), null, now);
            }
            if (accounts.accountExists(email)) {
                return null;
            }
            return accounts.latestPendingSignup(email, now)
                    .map(id -> issueRecovery(null, id, now)).orElse(null);
        });
    }

    Optional<RecoveryResult> recover(String token, String newPassword) {
        String tokenHash = hashToken(token);
        var target = accounts.findResetTarget(tokenHash, now());
        if (target.isEmpty()) {
            return Optional.empty();
        }
        String passwordHash = passwords.encode(newPassword);
        var result = transactions.execute(transaction -> {
            accounts.lockEmail(target.get().email());
            OffsetDateTime now = now();
            return accounts.findResetTarget(tokenHash, now).flatMap(current -> {
                if (current.signupId() != null) {
                    return accounts.activateSignup(current.signupId(), passwordHash, now).map(id -> {
                        accounts.deletePendingSignups(current.email());
                        return new RecoveryResult(id, current.email());
                    });
                }
                long userId = current.userId();
                if (!accounts.replacePassword(userId, passwordHash)) {
                    return Optional.empty();
                }
                accounts.revokeRecoveryAndSessions(userId);
                return Optional.of(new RecoveryResult(userId, current.email()));
            });
        });
        result.ifPresent(recovery -> mail.passwordChanged(recovery.email()));
        return result;
    }

    Optional<AccountPrincipal> verify(String token, String password) {
        var pending = accounts.findPendingSignup(hashToken(token), now());
        String hash = pending.map(AuthRepository.PendingSignup::passwordHash).orElse(dummyPasswordHash);
        if (!passwords.matches(password, hash) || pending.isEmpty()) {
            return Optional.empty();
        }
        var signup = pending.get();
        return transactions.execute(transaction -> {
            accounts.lockEmail(signup.email());
            return accounts.activateSignup(signup.id(), signup.passwordHash(), now()).map(userId -> {
                accounts.deletePendingSignups(signup.email());
                return new AccountPrincipal(userId, signup.email(), 0);
            });
        });
    }

    Optional<AccountPrincipal> login(String email, String password) {
        var account = accounts.findVerifiedAccount(email);
        String hash = account.map(AuthRepository.PasswordAccount::passwordHash).orElse(dummyPasswordHash);
        if (!passwords.matches(password, hash)) {
            return Optional.empty();
        }
        return account.map(user -> new AccountPrincipal(user.id(), user.email(), user.credentialVersion()));
    }

    boolean isCurrent(AccountPrincipal principal) {
        return accounts.isCurrentCredential(principal.id(), principal.credentialVersion());
    }

    @Scheduled(fixedDelay = 1, timeUnit = TimeUnit.HOURS)
    void cleanUpExpiredRequests() {
        accounts.deleteExpired(now());
    }

    private long requestEmail(String email, String sessionId, String purpose, boolean allowed,
            Function<OffsetDateTime, String> issue) {
        String flowHash = hashToken(sessionId);
        if (!allowed) {
            OffsetDateTime now = now();
            var attempts = accounts.recentFlowAttempts(flowHash, email, purpose, now.minusDays(1));
            long remaining = remainingSeconds(attempts, now);
            return remaining > 0 ? remaining : RESEND_DELAYS.getFirst().toSeconds();
        }
        var result = transactions.execute(transaction -> {
            accounts.lockEmail(email);
            OffsetDateTime now = now();
            var attempts = accounts.recentFlowAttempts(flowHash, email, purpose, now.minusDays(1));
            long remaining = remainingSeconds(attempts, now);
            if (remaining > 0) {
                return new EmailRequest(remaining, null);
            }
            accounts.recordFlowAttempt(flowHash, email, purpose, now);
            var updatedAttempts = new ArrayList<>(attempts);
            updatedAttempts.addFirst(now);
            var sends = accounts.recentSends(email, purpose, now.minusDays(1));
            String token = remainingSeconds(sends, now) == 0 ? issue.apply(now) : null;
            if (token != null) {
                accounts.recordSend(email, purpose, now);
            }
            return new EmailRequest(remainingSeconds(updatedAttempts, now), token);
        });
        if (result.token() != null) {
            if (purpose.equals(VERIFICATION)) {
                mail.verification(email, result.token());
            } else {
                mail.recovery(email, result.token());
            }
        }
        return result.resendAfterSeconds();
    }

    private static long remainingSeconds(List<OffsetDateTime> attempts, OffsetDateTime now) {
        OffsetDateTime available = now;
        for (int count = attempts.size(); count > 0; count--) {
            OffsetDateTime nextExpiry = attempts.get(count - 1).plusDays(1);
            if (count <= RESEND_DELAYS.size()) {
                OffsetDateTime cooldownEnd = attempts.getFirst().plus(RESEND_DELAYS.get(count - 1));
                if (!cooldownEnd.isAfter(nextExpiry)) {
                    if (cooldownEnd.isAfter(available)) {
                        available = cooldownEnd;
                    }
                    break;
                }
            }
            // Once the oldest attempt leaves the window, the cooldown can get shorter.
            available = nextExpiry;
        }
        return Math.ceilDiv(Duration.between(now, available).toNanos(), 1_000_000_000L);
    }

    private String issueVerification(long signupId) {
        String token = newToken();
        accounts.addVerificationToken(signupId, hashToken(token));
        return token;
    }

    private String issueRecovery(Long userId, Long signupId, OffsetDateTime now) {
        String token = newToken();
        accounts.addResetToken(hashToken(token), userId, signupId, now.plusMinutes(30));
        return token;
    }

    private String newToken() {
        byte[] bytes = new byte[32];
        random.nextBytes(bytes);
        return Base64.getUrlEncoder().withoutPadding().encodeToString(bytes);
    }

    private static String hashToken(String token) {
        try {
            return HexFormat.of().formatHex(MessageDigest.getInstance("SHA-256")
                    .digest(token.getBytes(StandardCharsets.US_ASCII)));
        } catch (NoSuchAlgorithmException exception) {
            throw new IllegalStateException("SHA-256 is required by the Java platform", exception);
        }
    }

    private static OffsetDateTime now() {
        return OffsetDateTime.now(ZoneOffset.UTC);
    }

    private record EmailRequest(long resendAfterSeconds, String token) {}

    record RecoveryResult(long userId, String email) {}

    public record AccountPrincipal(long id, String email, long credentialVersion) implements Principal, Serializable {
        @Override
        public String getName() {
            // Spring Session indexes sessions by an immutable internal ID, not an email
            // address.
            return Long.toString(id);
        }
    }
}
