package com.patryk.sowon_list.auth;

import java.util.List;
import java.util.Locale;
import java.util.Optional;

import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import jakarta.validation.Valid;
import jakarta.validation.constraints.Email;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Pattern;
import jakarta.validation.constraints.Size;

import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.http.converter.HttpMessageNotReadableException;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.security.web.authentication.logout.SecurityContextLogoutHandler;
import org.springframework.security.web.authentication.session.SessionAuthenticationStrategy;
import org.springframework.security.web.context.HttpSessionSecurityContextRepository;
import org.springframework.security.web.csrf.CsrfToken;
import org.springframework.web.bind.MethodArgumentNotValidException;
import org.springframework.web.bind.annotation.ExceptionHandler;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.server.ResponseStatusException;

import com.patryk.sowon_list.auth.PasswordAccounts.AccountPrincipal;

@RestController
@RequestMapping("/api/auth")
class AuthController {
    private static final String VERIFICATION_EMAIL_ACTION = "signup_email";
    private final PasswordAccounts accounts;
    private final SessionAuthenticationStrategy sessions;
    private final HttpSessionSecurityContextRepository contexts;
    private final SecurityContextLogoutHandler logout = new SecurityContextLogoutHandler();

    AuthController(PasswordAccounts accounts, SessionAuthenticationStrategy sessions,
            HttpSessionSecurityContextRepository contexts) {
        this.accounts = accounts;
        this.sessions = sessions;
        this.contexts = contexts;
    }

    @PostMapping(path = "/register", consumes = MediaType.APPLICATION_JSON_VALUE)
    @ResponseStatus(HttpStatus.ACCEPTED)
    EmailRequestResponse register(@Valid @RequestBody Registration registration, HttpServletRequest request) {
        boolean allowed = accounts.allowRequest(VERIFICATION_EMAIL_ACTION, request.getRemoteAddr());
        return new EmailRequestResponse(accounts.register(registration.email(), registration.password(),
                request.getSession().getId(), allowed));
    }

    @PostMapping(path = "/verification/resend", consumes = MediaType.APPLICATION_JSON_VALUE)
    @ResponseStatus(HttpStatus.ACCEPTED)
    EmailRequestResponse resend(@Valid @RequestBody EmailAddress address, HttpServletRequest request) {
        boolean allowed = accounts.allowRequest(VERIFICATION_EMAIL_ACTION, request.getRemoteAddr());
        return new EmailRequestResponse(accounts.resend(address.email(), request.getSession().getId(), allowed));
    }

    @PostMapping(path = "/password-reset/request", consumes = MediaType.APPLICATION_JSON_VALUE)
    @ResponseStatus(HttpStatus.ACCEPTED)
    EmailRequestResponse requestRecovery(@Valid @RequestBody EmailAddress address, HttpServletRequest request) {
        boolean allowed = accounts.allowRequest("password_reset_email", request.getRemoteAddr());
        return new EmailRequestResponse(accounts.requestRecovery(address.email(), request.getSession().getId(),
                allowed));
    }

    @PostMapping(path = "/password-reset/confirm", consumes = MediaType.APPLICATION_JSON_VALUE)
    @ResponseStatus(HttpStatus.NO_CONTENT)
    void confirmRecovery(@Valid @RequestBody RecoveryConfirmation confirmation, HttpServletRequest request,
            HttpServletResponse response, @AuthenticationPrincipal AccountPrincipal signedIn) {
        requireRateLimit("password_reset_confirm", request);
        var recovery = accounts.recover(confirmation.token(), confirmation.newPassword())
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.UNAUTHORIZED));
        if (signedIn != null && signedIn.id() == recovery.userId()) {
            logout.logout(request, response, SecurityContextHolder.getContext().getAuthentication());
        }
    }

    @PostMapping(path = "/verify-email", consumes = MediaType.APPLICATION_JSON_VALUE)
    @ResponseStatus(HttpStatus.CREATED)
    AccountResponse verify(@Valid @RequestBody Confirmation confirmation, HttpServletRequest request,
            HttpServletResponse response) {
        requireRateLimit("verify_email", request);
        return signIn(accounts.verify(confirmation.token(), confirmation.password()), request, response);
    }

    @PostMapping(path = "/login", consumes = MediaType.APPLICATION_JSON_VALUE)
    AccountResponse login(@Valid @RequestBody Login login, HttpServletRequest request,
            HttpServletResponse response) {
        requireRateLimit("password_login", request);
        return signIn(accounts.login(login.email(), login.password()), request, response);
    }

    @GetMapping("/me")
    AccountResponse me(@AuthenticationPrincipal AccountPrincipal account) {
        return new AccountResponse(account.email());
    }

    @GetMapping("/csrf")
    CsrfResponse csrf(CsrfToken token) {
        return new CsrfResponse(token.getHeaderName(), token.getToken());
    }

    @ExceptionHandler({MethodArgumentNotValidException.class, HttpMessageNotReadableException.class})
    @ResponseStatus(HttpStatus.BAD_REQUEST)
    void invalidRequest() {
        // Validation and JSON parser exceptions may contain a rejected password or token.
    }

    private AccountResponse signIn(Optional<AccountPrincipal> candidate, HttpServletRequest request,
            HttpServletResponse response) {
        AccountPrincipal account = candidate.orElseThrow(() -> new ResponseStatusException(HttpStatus.UNAUTHORIZED));
        var authentication = UsernamePasswordAuthenticationToken.authenticated(account, null, List.of());
        sessions.onAuthentication(authentication, request, response);
        var context = SecurityContextHolder.createEmptyContext();
        context.setAuthentication(authentication);
        SecurityContextHolder.setContext(context);
        contexts.saveContext(context, request, response);
        return new AccountResponse(account.email());
    }

    private void requireRateLimit(String action, HttpServletRequest request) {
        if (!accounts.allowRequest(action, request.getRemoteAddr())) {
            throw new ResponseStatusException(HttpStatus.TOO_MANY_REQUESTS);
        }
    }

    private static String normalizeEmail(String email) {
        return email == null ? null : email.strip().toLowerCase(Locale.ROOT);
    }

    record Registration(@NotBlank @Email @Size(max = 254) String email,
            @NotNull @Size(min = 15, max = 128) String password) {
        Registration {
            email = normalizeEmail(email);
        }
    }

    record EmailAddress(@NotBlank @Email @Size(max = 254) String email) {
        EmailAddress {
            email = normalizeEmail(email);
        }
    }

    record Login(@NotBlank @Email @Size(max = 254) String email,
            @NotNull @Size(min = 1, max = 128) String password) {
        Login {
            email = normalizeEmail(email);
        }
    }

    record Confirmation(@NotNull @Pattern(regexp = "[A-Za-z0-9_-]{43}") String token,
            @NotNull @Size(min = 1, max = 128) String password) {}

    record RecoveryConfirmation(@NotNull @Pattern(regexp = "[A-Za-z0-9_-]{43}") String token,
            @NotNull @Size(min = 15, max = 128) String newPassword) {}

    record EmailRequestResponse(long resendAfterSeconds) {}

    record AccountResponse(String email) {}

    record CsrfResponse(String headerName, String token) {}
}
