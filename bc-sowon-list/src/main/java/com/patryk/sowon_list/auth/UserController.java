package com.patryk.sowon_list.auth;

import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;

import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.Authentication;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.security.web.authentication.logout.SecurityContextLogoutHandler;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.RequestHeader;
import org.springframework.web.bind.annotation.RestController;

import com.patryk.sowon_list.auth.PasswordAccounts.AccountPrincipal;

@RestController
class UserController {
    private final AccountDeletion accounts;
    private final AccountSessions sessions;
    private final SecurityContextLogoutHandler logout = new SecurityContextLogoutHandler();

    UserController(AccountDeletion accounts, AccountSessions sessions) {
        this.accounts = accounts;
        this.sessions = sessions;
    }

    @DeleteMapping("/api/users/me")
    ResponseEntity<DeletionError> deleteAccount(@AuthenticationPrincipal AccountPrincipal account,
            Authentication authentication, HttpServletRequest request, HttpServletResponse response,
            @RequestHeader(name = "X-Expected-Account", required = false) String expectedAccount) {
        if (expectedAccount != null && !expectedAccount.equals(Long.toString(account.id()))) {
            return ResponseEntity.status(HttpStatus.CONFLICT).body(new DeletionError("account_changed"));
        }
        if (!sessions.isRecent(authentication)) {
            return ResponseEntity.status(HttpStatus.FORBIDDEN).body(new DeletionError("reauthentication_required"));
        }
        boolean deleted = accounts.delete(account);
        logout.logout(request, response, authentication);
        return deleted ? ResponseEntity.noContent().build() : ResponseEntity.status(HttpStatus.UNAUTHORIZED).build();
    }

    record DeletionError(String code) {}
}
