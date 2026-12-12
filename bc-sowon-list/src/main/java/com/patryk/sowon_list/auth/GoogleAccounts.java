package com.patryk.sowon_list.auth;

import java.util.Locale;
import java.util.Optional;

import org.springframework.security.oauth2.core.oidc.OidcIdToken;
import org.springframework.stereotype.Service;
import org.springframework.transaction.support.TransactionTemplate;
import org.springframework.util.StringUtils;

import com.patryk.sowon_list.auth.PasswordAccounts.AccountPrincipal;

@Service
class GoogleAccounts {
    private final AuthRepository accounts;
    private final TransactionTemplate transactions;

    GoogleAccounts(AuthRepository accounts, TransactionTemplate transactions) {
        this.accounts = accounts;
        this.transactions = transactions;
    }

    Optional<AccountPrincipal> signIn(OidcIdToken identity) {
        String subject = identity.getSubject();
        if (!StringUtils.hasText(subject)) {
            return Optional.empty();
        }
        return accounts.findGoogleAccount(subject).or(() -> register(identity, subject));
    }

    private Optional<AccountPrincipal> register(OidcIdToken identity, String subject) {
        String address = identity.getEmail();
        if (!StringUtils.hasText(address) || !Boolean.TRUE.equals(identity.getEmailVerified())) {
            return Optional.empty();
        }
        String email = address.strip().toLowerCase(Locale.ROOT);
        // For third-party addresses, Google's verification may no longer reflect mailbox ownership.
        if (!email.endsWith("@gmail.com") && !StringUtils.hasText(identity.getClaimAsString("hd"))) {
            return Optional.empty();
        }

        return transactions.execute(transaction -> {
            accounts.lockEmail(email);
            if (accounts.createGoogleAccount(email, subject)) {
                accounts.deletePendingSignups(email);
            }
            // Both unique constraints can race. Only the same Google subject can sign in.
            return accounts.findGoogleAccount(subject);
        });
    }
}
