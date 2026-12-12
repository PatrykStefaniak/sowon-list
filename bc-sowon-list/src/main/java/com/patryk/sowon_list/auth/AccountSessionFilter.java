package com.patryk.sowon_list.auth;

import java.io.IOException;

import jakarta.servlet.FilterChain;
import jakarta.servlet.ServletException;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;

import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.security.web.authentication.logout.SecurityContextLogoutHandler;
import org.springframework.web.filter.OncePerRequestFilter;

import com.patryk.sowon_list.auth.PasswordAccounts.AccountPrincipal;

final class AccountSessionFilter extends OncePerRequestFilter {
    private final PasswordAccounts accounts;
    private final SecurityContextLogoutHandler logout = new SecurityContextLogoutHandler();

    AccountSessionFilter(PasswordAccounts accounts) {
        this.accounts = accounts;
    }

    @Override
    protected void doFilterInternal(HttpServletRequest request, HttpServletResponse response, FilterChain chain)
            throws ServletException, IOException {
        var authentication = SecurityContextHolder.getContext().getAuthentication();
        // An in-flight sign-in may save a session after a password reset or account deletion.
        if (authentication != null && authentication.getPrincipal() instanceof AccountPrincipal principal
                && !accounts.isCurrent(principal)) {
            logout.logout(request, response, authentication);
        }
        chain.doFilter(request, response);
    }
}
