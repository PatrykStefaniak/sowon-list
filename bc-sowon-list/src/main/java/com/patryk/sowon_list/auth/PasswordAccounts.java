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
import java.util.Base64;
import java.util.HexFormat;
import java.util.List;
import java.util.Optional;
import java.util.concurrent.TimeUnit;

import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.stereotype.Service;
import org.springframework.transaction.support.TransactionTemplate;

@Service
class PasswordAccounts {
    private static final String VERIFICATION = "signup_verification";
    private static final List<Duration> RESEND_DELAYS = List.of(
            Duration.ofMinutes(1), Duration.ofMinutes(5), Duration.ofMinutes(15), Duration.ofHours(1));

    private final AuthRepository accounts;
    private final TransactionTemplate transactions;
    private final PasswordEncoder passwords;
    private final VerificationMail mail;
    private final SecureRandom random = new SecureRandom();
    private final String dummyPasswordHash;

    PasswordAccounts(AuthRepository accounts, TransactionTemplate transactions, PasswordEncoder passwords,
            VerificationMail mail) {
        this.accounts = accounts;
        this.transactions = transactions;
        this.passwords = passwords;
        this.mail = mail;
        this.dummyPasswordHash = passwords.encode(newToken());
    }

    boolean allowRequest(String action, String address) {
        return accounts.allowRequest(action, address, now());
    }

    void register(String email, String password) {
        // The work for an existing address is the same as for a new one; SMTP never
        // runs on the request thread.
        String passwordHash = passwords.encode(password);
        String token = transactions.execute(transaction -> {
            accounts.lockEmail(email);
            OffsetDateTime now = now();
            if (!maySend(email, now) || accounts.accountExists(email)) {
                return null;
            }
            long signupId = accounts.createPendingSignup(email, passwordHash, now.plusDays(1));
            return issueVerification(signupId, email, now);
        });
        if (token != null) {
            mail.send(email, token);
        }
    }

    void resend(String email) {
        String token = transactions.execute(transaction -> {
            accounts.lockEmail(email);
            OffsetDateTime now = now();
            if (!maySend(email, now) || accounts.accountExists(email)) {
                return null;
            }
            return accounts.latestPendingSignup(email, now)
                    .map(id -> issueVerification(id, email, now)).orElse(null);
        });
        if (token != null) {
            mail.send(email, token);
        }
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
            return accounts.verifySignup(signup, now()).map(userId -> {
                accounts.deletePendingSignups(signup.email());
                return new AccountPrincipal(userId, signup.email());
            });
        });
    }

    Optional<AccountPrincipal> login(String email, String password) {
        var account = accounts.findVerifiedAccount(email);
        String hash = account.map(AuthRepository.PasswordAccount::passwordHash).orElse(dummyPasswordHash);
        if (!passwords.matches(password, hash)) {
            return Optional.empty();
        }
        return account.map(user -> new AccountPrincipal(user.id(), user.email()));
    }

    @Scheduled(fixedDelay = 1, timeUnit = TimeUnit.HOURS)
    void cleanUpExpiredRequests() {
        accounts.deleteExpired(now());
    }

    private boolean maySend(String email, OffsetDateTime now) {
        var sends = accounts.recentSends(email, VERIFICATION, now.minusDays(1));
        if (sends.isEmpty()) {
            return true;
        }
        return sends.size() <= RESEND_DELAYS.size()
                && !now.isBefore(sends.getFirst().plus(RESEND_DELAYS.get(sends.size() - 1)));
    }

    private String issueVerification(long signupId, String email, OffsetDateTime now) {
        String token = newToken();
        accounts.addVerificationToken(signupId, hashToken(token));
        accounts.recordSend(email, VERIFICATION, now);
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

    record AccountPrincipal(long id, String email) implements Principal, Serializable {
        @Override
        public String getName() {
            // Spring Session indexes sessions by an immutable internal ID, not an email
            // address.
            return Long.toString(id);
        }
    }
}
