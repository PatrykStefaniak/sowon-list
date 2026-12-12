package com.patryk.sowon_list.auth;

import java.time.Duration;
import java.time.Instant;
import java.util.List;

import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;

import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.core.Authentication;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.security.web.authentication.session.SessionAuthenticationStrategy;
import org.springframework.security.web.context.HttpSessionSecurityContextRepository;
import org.springframework.stereotype.Component;

import com.patryk.sowon_list.auth.PasswordAccounts.AccountPrincipal;

@Component
class AccountSessions {
    private static final Duration RECENT_SIGN_IN = Duration.ofMinutes(5);
    private final SessionAuthenticationStrategy sessions;
    private final HttpSessionSecurityContextRepository contexts;

    AccountSessions(SessionAuthenticationStrategy sessions, HttpSessionSecurityContextRepository contexts) {
        this.sessions = sessions;
        this.contexts = contexts;
    }

    void signIn(AccountPrincipal account, HttpServletRequest request, HttpServletResponse response) {
        var authentication = UsernamePasswordAuthenticationToken.authenticated(account, null, List.of());
        authentication.setDetails(Instant.now());
        sessions.onAuthentication(authentication, request, response);
        var context = SecurityContextHolder.createEmptyContext();
        context.setAuthentication(authentication);
        SecurityContextHolder.setContext(context);
        contexts.saveContext(context, request, response);
    }

    boolean isRecent(Authentication authentication) {
        return authentication.getDetails() instanceof Instant signedInAt
                && signedInAt.isAfter(Instant.now().minus(RECENT_SIGN_IN));
    }
}
