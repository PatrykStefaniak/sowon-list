package com.patryk.sowon_list.auth;

import java.util.Locale;

import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import com.patryk.sowon_list.auth.PasswordAccounts.AccountPrincipal;

@Service
class AccountDeletion {
    private final AuthRepository accounts;

    AccountDeletion(AuthRepository accounts) {
        this.accounts = accounts;
    }

    @Transactional
    boolean delete(AccountPrincipal account) {
        String email = account.email().toLowerCase(Locale.ROOT);
        accounts.lockEmail(email);
        if (!accounts.deleteAccount(account)) {
            return false;
        }
        accounts.deletePendingSignups(email);
        accounts.revokeSessions(account.id());
        return true;
    }
}
