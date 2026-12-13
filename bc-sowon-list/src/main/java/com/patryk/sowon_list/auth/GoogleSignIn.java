package com.patryk.sowon_list.auth;

import java.net.URI;

import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;

import org.springframework.beans.factory.annotation.Value;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.security.config.ObjectPostProcessor;
import org.springframework.security.config.annotation.web.builders.HttpSecurity;
import org.springframework.security.config.oauth2.client.CommonOAuth2Provider;
import org.springframework.security.core.Authentication;
import org.springframework.security.oauth2.client.OAuth2AuthorizedClient;
import org.springframework.security.oauth2.client.oidc.userinfo.OidcUserService;
import org.springframework.security.oauth2.client.registration.ClientRegistrationRepository;
import org.springframework.security.oauth2.client.registration.InMemoryClientRegistrationRepository;
import org.springframework.security.oauth2.client.web.OAuth2AuthorizedClientRepository;
import org.springframework.security.oauth2.client.web.OAuth2LoginAuthenticationFilter;
import org.springframework.security.oauth2.core.oidc.user.OidcUser;
import org.springframework.security.web.authentication.session.NullAuthenticatedSessionStrategy;
import org.springframework.security.web.context.RequestAttributeSecurityContextRepository;
import org.springframework.util.Assert;

@Configuration(proxyBeanMethods = false)
class GoogleSignIn {
    private static final String AUTHORIZATION_BASE = "/api/auth/oauth2";
    static final String START = AUTHORIZATION_BASE + "/google";
    static final String CALLBACK = "/api/auth/google/callback";

    @Bean
    @ConditionalOnProperty(name = {"SOWON_GOOGLE_CLIENT_ID", "SOWON_GOOGLE_CLIENT_SECRET"})
    ClientRegistrationRepository googleClient(@Value("${SOWON_GOOGLE_CLIENT_ID}") String clientId,
            @Value("${SOWON_GOOGLE_CLIENT_SECRET}") String clientSecret,
            @Value("${SOWON_GOOGLE_CALLBACK_URL:http://localhost:8080" + CALLBACK + "}") String callbackUrl) {
        Assert.hasText(clientSecret, "SOWON_GOOGLE_CLIENT_SECRET must not be blank");
        var client = CommonOAuth2Provider.GOOGLE.getBuilder("google")
                .clientId(clientId).clientSecret(clientSecret).redirectUri(callbackUrl)
                .scope("openid", "email").build();
        return new InMemoryClientRegistrationRepository(client);
    }

    static void configure(HttpSecurity http, ClientRegistrationRepository clients, GoogleAccounts accounts,
            AccountSessions sessions, URI frontendOrigin) {
        Assert.isTrue(("http".equals(frontendOrigin.getScheme()) || "https".equals(frontendOrigin.getScheme()))
                && frontendOrigin.getHost() != null
                && frontendOrigin.getRawUserInfo() == null
                && frontendOrigin.getRawQuery() == null
                && frontendOrigin.getRawFragment() == null
                && (frontendOrigin.getRawPath().isEmpty() || frontendOrigin.getRawPath().equals("/")),
                "SOWON_GOOGLE_RETURN_ORIGIN must be an HTTP(S) origin");
        // Never construct the return URL from a callback parameter or request header.
        String successUrl = frontendOrigin.resolve("/?googleSignIn=success").toASCIIString();
        String failureUrl = frontendOrigin.resolve("/?googleSignIn=failed").toASCIIString();
        var oidc = new OidcUserService();
        oidc.setRetrieveUserInfo(request -> false);
        http.oauth2Login(google -> google.clientRegistrationRepository(clients)
                .loginPage(START)
                .authorizationEndpoint(endpoint -> endpoint.baseUri(AUTHORIZATION_BASE))
                .redirectionEndpoint(endpoint -> endpoint.baseUri(CALLBACK))
                .userInfoEndpoint(endpoint -> endpoint.oidcUserService(oidc))
                .authorizedClientRepository(new DiscardedGoogleTokens())
                .withObjectPostProcessor(new ObjectPostProcessor<OAuth2LoginAuthenticationFilter>() {
                    @Override
                    public <F extends OAuth2LoginAuthenticationFilter> F postProcess(F filter) {
                        // Only the local account can replace the existing session or rotate its ID.
                        filter.setSecurityContextRepository(new RequestAttributeSecurityContextRepository());
                        filter.setSessionAuthenticationStrategy(new NullAuthenticatedSessionStrategy());
                        return filter;
                    }
                })
                .successHandler((request, response, authentication) -> {
                    response.setHeader("Referrer-Policy", "no-referrer");
                    if (authentication.getPrincipal() instanceof OidcUser user) {
                        var account = accounts.signIn(user.getIdToken());
                        if (account.isPresent()) {
                            sessions.signIn(account.get(), request, response);
                            response.sendRedirect(successUrl);
                            return;
                        }
                    }
                    response.sendRedirect(failureUrl);
                })
                .failureHandler((request, response, failure) -> {
                    response.setHeader("Referrer-Policy", "no-referrer");
                    response.sendRedirect(failureUrl);
                }));
    }

    // This application signs users in; it does not call Google APIs on their behalf.
    private static final class DiscardedGoogleTokens implements OAuth2AuthorizedClientRepository {
        @Override
        public <T extends OAuth2AuthorizedClient> T loadAuthorizedClient(String registrationId,
                Authentication principal, HttpServletRequest request) {
            return null;
        }

        @Override
        public void saveAuthorizedClient(OAuth2AuthorizedClient client, Authentication principal,
                HttpServletRequest request, HttpServletResponse response) {
        }

        @Override
        public void removeAuthorizedClient(String registrationId, Authentication principal,
                HttpServletRequest request, HttpServletResponse response) {
        }
    }
}
