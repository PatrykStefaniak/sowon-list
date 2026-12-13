package com.patryk.sowon_list.auth;

import java.sql.Types;
import java.time.OffsetDateTime;
import java.util.List;
import java.util.Optional;

import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Repository;

import com.patryk.sowon_list.auth.PasswordAccounts.AccountPrincipal;

@Repository
class AuthRepository {
    private final JdbcClient jdbc;

    AuthRepository(JdbcClient jdbc) {
        this.jdbc = jdbc;
    }

    // Serialize account creation and email flows for this address, across app instances.
    void lockEmail(String email) {
        jdbc.sql("SELECT 1 FROM pg_advisory_xact_lock(hashtextextended(:email, 0))")
                .param("email", email).query(Integer.class).single();
    }

    boolean accountExists(String email) {
        return jdbc.sql("SELECT EXISTS (SELECT 1 FROM users WHERE lower(email) = :email)")
                .param("email", email).query(Boolean.class).single();
    }

    Optional<String> findSignInMethod(AccountPrincipal account) {
        return jdbc.sql("""
                SELECT CASE WHEN google_subject IS NULL THEN 'password' ELSE 'google' END
                FROM users WHERE id = :id AND credential_version = :version
                """).param("id", account.id()).param("version", account.credentialVersion())
                .query(String.class).optional();
    }

    Optional<AccountPrincipal> findGoogleAccount(String subject) {
        return jdbc.sql("SELECT id, email, credential_version FROM users WHERE google_subject = :subject")
                .param("subject", subject).query((row, index) ->
                        new AccountPrincipal(row.getLong("id"), row.getString("email"),
                                row.getLong("credential_version"))).optional();
    }

    boolean createGoogleAccount(String email, String subject) {
        return jdbc.sql("""
                INSERT INTO users (email, google_subject, email_verified_at)
                VALUES (:email, :subject, now()) ON CONFLICT DO NOTHING
                """).param("email", email).param("subject", subject).update() == 1;
    }

    Optional<PasswordAccount> findVerifiedAccount(String email) {
        return jdbc.sql("""
                SELECT id, email, password_hash, credential_version
                FROM users
                WHERE lower(email) = :email AND email_verified_at IS NOT NULL AND password_hash IS NOT NULL
                """).param("email", email).query((row, index) ->
                new PasswordAccount(row.getLong("id"), row.getString("email"), row.getString("password_hash"),
                        row.getLong("credential_version")))
                .optional();
    }

    long createPendingSignup(String email, String passwordHash, OffsetDateTime expiresAt) {
        return jdbc.sql("""
                INSERT INTO pending_signups (email, password_hash, expires_at)
                VALUES (:email, :password, :expires) RETURNING id
                """).param("email", email).param("password", passwordHash).param("expires", expiresAt)
                .query(Long.class).single();
    }

    Optional<Long> latestPendingSignup(String email, OffsetDateTime now) {
        return jdbc.sql("""
                SELECT id FROM pending_signups
                WHERE email = :email AND expires_at > :now
                ORDER BY id DESC LIMIT 1
                """).param("email", email).param("now", now).query(Long.class).optional();
    }

    Optional<PendingSignup> findPendingSignup(String tokenHash, OffsetDateTime now) {
        return jdbc.sql("""
                SELECT s.id, s.email, s.password_hash
                FROM signup_verification_tokens t JOIN pending_signups s ON s.id = t.signup_id
                WHERE t.token_hash = :token AND s.expires_at > :now
                """).param("token", tokenHash).param("now", now).query((row, index) ->
                new PendingSignup(row.getLong("id"), row.getString("email"), row.getString("password_hash")))
                .optional();
    }

    Optional<Long> activateSignup(long signupId, String passwordHash, OffsetDateTime now) {
        // The unique index also protects against other account creation paths.
        return jdbc.sql("""
                INSERT INTO users (email, password_hash, email_verified_at)
                SELECT email, :password, :now FROM pending_signups WHERE id = :id AND expires_at > :now
                ON CONFLICT (lower(email)) DO NOTHING RETURNING id
                """).param("id", signupId).param("password", passwordHash).param("now", now)
                .query(Long.class).optional();
    }

    void deletePendingSignups(String email) {
        jdbc.sql("DELETE FROM pending_signups WHERE email = :email").param("email", email).update();
    }

    void addVerificationToken(long signupId, String tokenHash) {
        jdbc.sql("INSERT INTO signup_verification_tokens (token_hash, signup_id) VALUES (:token, :id)")
                .param("token", tokenHash).param("id", signupId).update();
    }

    List<OffsetDateTime> recentSends(String email, String purpose, OffsetDateTime since) {
        return jdbc.sql("""
                SELECT sent_at FROM auth_email_sends
                WHERE email = :email AND purpose = :purpose AND sent_at > :since
                ORDER BY sent_at DESC LIMIT 5
                """).param("email", email).param("purpose", purpose).param("since", since)
                .query((row, index) -> row.getObject("sent_at", OffsetDateTime.class)).list();
    }

    void recordSend(String email, String purpose, OffsetDateTime now) {
        jdbc.sql("INSERT INTO auth_email_sends (email, purpose, sent_at) VALUES (:email, :purpose, :now)")
                .param("email", email).param("purpose", purpose).param("now", now).update();
    }

    List<OffsetDateTime> recentFlowAttempts(String flowHash, String email, String purpose, OffsetDateTime since) {
        return jdbc.sql("""
                SELECT attempted_at FROM auth_email_flow_attempts
                WHERE flow_hash = :flow AND email = :email AND purpose = :purpose AND attempted_at > :since
                ORDER BY attempted_at DESC LIMIT 5
                """).param("flow", flowHash).param("email", email).param("purpose", purpose).param("since", since)
                .query((row, index) -> row.getObject("attempted_at", OffsetDateTime.class)).list();
    }

    void recordFlowAttempt(String flowHash, String email, String purpose, OffsetDateTime now) {
        jdbc.sql("""
                INSERT INTO auth_email_flow_attempts (flow_hash, email, purpose, attempted_at)
                VALUES (:flow, :email, :purpose, :now)
                """).param("flow", flowHash).param("email", email).param("purpose", purpose)
                .param("now", now).update();
    }

    void addResetToken(String tokenHash, Long userId, Long signupId, OffsetDateTime expiresAt) {
        jdbc.sql("""
                INSERT INTO password_reset_tokens (token_hash, user_id, signup_id, expires_at)
                VALUES (:token, :user, :signup, :expires)
                """).param("token", tokenHash).param("user", userId, Types.BIGINT)
                .param("signup", signupId, Types.BIGINT).param("expires", expiresAt).update();
    }

    Optional<ResetTarget> findResetTarget(String tokenHash, OffsetDateTime now) {
        return jdbc.sql("""
                SELECT t.user_id, t.signup_id, COALESCE(lower(u.email), s.email) AS email
                FROM password_reset_tokens t
                LEFT JOIN users u ON u.id = t.user_id
                LEFT JOIN pending_signups s ON s.id = t.signup_id
                WHERE t.token_hash = :token AND t.expires_at > :now
                  AND ((u.email_verified_at IS NOT NULL AND u.password_hash IS NOT NULL) OR s.expires_at > :now)
                """).param("token", tokenHash).param("now", now).query((row, index) -> new ResetTarget(
                        row.getObject("user_id", Long.class), row.getObject("signup_id", Long.class),
                        row.getString("email"))).optional();
    }

    boolean replacePassword(long userId, String passwordHash) {
        return jdbc.sql("""
                UPDATE users SET password_hash = :password, credential_version = credential_version + 1
                WHERE id = :id AND email_verified_at IS NOT NULL AND password_hash IS NOT NULL
                """).param("id", userId).param("password", passwordHash).update() == 1;
    }

    void revokeRecoveryAndSessions(long userId) {
        jdbc.sql("DELETE FROM password_reset_tokens WHERE user_id = :id").param("id", userId).update();
        revokeSessions(userId);
    }

    void revokeSessions(long userId) {
        jdbc.sql("DELETE FROM spring_session WHERE principal_name = :principal")
                .param("principal", Long.toString(userId)).update();
    }

    boolean deleteAccount(AccountPrincipal account) {
        return jdbc.sql("DELETE FROM users WHERE id = :id AND credential_version = :version")
                .param("id", account.id()).param("version", account.credentialVersion()).update() == 1;
    }

    boolean isCurrentCredential(long userId, long credentialVersion) {
        return jdbc.sql("""
                SELECT EXISTS (SELECT 1 FROM users WHERE id = :id AND credential_version = :version)
                """).param("id", userId).param("version", credentialVersion).query(Boolean.class).single();
    }

    boolean allowRequest(String action, String address, OffsetDateTime now) {
        return jdbc.sql("""
                INSERT INTO auth_request_limits (action, client_address, window_start, requests)
                VALUES (:action, :address, date_bin('15 minutes', :now, TIMESTAMPTZ '2000-01-01 00:00:00+00'), 1)
                ON CONFLICT (action, client_address, window_start)
                DO UPDATE SET requests = auth_request_limits.requests + 1
                WHERE auth_request_limits.requests < 30
                RETURNING requests
                """).param("action", action).param("address", address).param("now", now)
                .query(Integer.class).optional().isPresent();
    }

    void deleteExpired(OffsetDateTime now) {
        jdbc.sql("DELETE FROM pending_signups WHERE expires_at <= :now").param("now", now).update();
        jdbc.sql("DELETE FROM password_reset_tokens WHERE expires_at <= :now").param("now", now).update();
        jdbc.sql("DELETE FROM auth_email_sends WHERE sent_at <= :cutoff").param("cutoff", now.minusDays(1)).update();
        jdbc.sql("DELETE FROM auth_email_flow_attempts WHERE attempted_at <= :cutoff")
                .param("cutoff", now.minusDays(1)).update();
        jdbc.sql("DELETE FROM auth_request_limits WHERE window_start <= :cutoff")
                .param("cutoff", now.minusHours(1)).update();
    }

    record PendingSignup(long id, String email, String passwordHash) {}

    record PasswordAccount(long id, String email, String passwordHash, long credentialVersion) {}

    record ResetTarget(Long userId, Long signupId, String email) {}
}
