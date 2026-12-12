package com.patryk.sowon_list.auth;

import java.util.List;

import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;

import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.security.web.authentication.session.SessionAuthenticationStrategy;
import org.springframework.security.web.context.HttpSessionSecurityContextRepository;
import org.springframework.stereotype.Component;

import com.patryk.sowon_list.auth.PasswordAccounts.AccountPrincipal;

@Component
class AccountSessions {
    private final SessionAuthenticationStrategy sessions;
    private final HttpSessionSecurityContextRepository contexts;

    AccountSessions(SessionAuthenticationStrategy sessions, HttpSessionSecurityContextRepository contexts) {
        this.sessions = sessions;
        this.contexts = contexts;
    }

    void signIn(AccountPrincipal account, HttpServletRequest request, HttpServletResponse response) {
        var authentication = UsernamePasswordAuthenticationToken.authenticated(account, null, List.of());
        sessions.onAuthentication(authentication, request, response);
        var context = SecurityContextHolder.createEmptyContext();
        context.setAuthentication(authentication);
        SecurityContextHolder.setContext(context);
        contexts.saveContext(context, request, response);
    }
}
