package ua.fulla.common;

import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import jakarta.servlet.http.HttpSession;
import java.util.List;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.core.authority.SimpleGrantedAuthority;
import org.springframework.security.core.context.SecurityContext;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.security.web.context.SecurityContextRepository;
import org.springframework.stereotype.Component;

/**
 * Manual login/logout for the login controllers (ADR-0006): there is no UserDetailsService,
 * each feature checks the password against its own table and then calls {@link #login}.
 */
@Component
public class SessionLogin {

    private final SecurityContextRepository contextRepository;
    private final AccountSessions accountSessions;

    /** @param contextRepository the same bean the filter chain reads the login from (SecurityConfig) */
    SessionLogin(SecurityContextRepository contextRepository, AccountSessions accountSessions) {
        this.contextRepository = contextRepository;
        this.accountSessions = accountSessions;
    }

    /** Starts a fresh session for the account; any earlier login in this browser is replaced. */
    public void login(HttpServletRequest request, HttpServletResponse response, SessionAccount account) {
        // A new session = a new session ID (no session fixation) and nothing left of the old login.
        HttpSession old = request.getSession(false);
        if (old != null) {
            accountSessions.remove(old);
            old.invalidate();
        }
        HttpSession session = request.getSession(true);
        accountSessions.add(account, session);
        saveAuthentication(request, response, account);
    }

    /**
     * Keeps the session and its ID, but replaces the principal, e.g. after the buyer changed the
     * email or phone ({@code GET /api/session} then shows the new login). The role stays.
     */
    public void updatePrincipal(HttpServletRequest request, HttpServletResponse response, SessionAccount account) {
        saveAuthentication(request, response, account);
    }

    private void saveAuthentication(HttpServletRequest request, HttpServletResponse response,
            SessionAccount account) {
        var authority = new SimpleGrantedAuthority("ROLE_" + account.accountType().name());
        var authentication = UsernamePasswordAuthenticationToken.authenticated(account, null, List.of(authority));
        SecurityContext context = SecurityContextHolder.createEmptyContext();
        context.setAuthentication(authentication);
        SecurityContextHolder.setContext(context);
        // Spring Security does not save the context by itself for a manual login.
        contextRepository.saveContext(context, request, response);
    }

    public void logout(HttpServletRequest request) {
        HttpSession session = request.getSession(false);
        if (session != null) {
            accountSessions.remove(session);
            session.invalidate();
        }
        SecurityContextHolder.clearContext();
    }
}
