package ua.fulla.admin;

import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import org.springframework.http.HttpStatus;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;
import ua.fulla.common.AttemptLimiter;
import ua.fulla.common.SessionAccount;
import ua.fulla.common.SessionAccount.AccountType;
import ua.fulla.common.SessionLogin;

/** {@code POST /api/admin/login} and {@code /logout} (ADR-0034). There is no registration. */
@RestController
class AdminAuthController {

    record CredentialsRequest(String email, String password) {

        // Never print the password, e.g. if the record ends up in a log line.
        @Override
        public String toString() {
            return "CredentialsRequest[email=" + email + ", password=***]";
        }
    }

    record AdminSessionResponse(String email) {}

    private final AdminAuthService service;
    private final SessionLogin sessionLogin;
    private final AttemptLimiter attemptLimiter;

    AdminAuthController(AdminAuthService service, SessionLogin sessionLogin, AttemptLimiter attemptLimiter) {
        this.service = service;
        this.sessionLogin = sessionLogin;
        this.attemptLimiter = attemptLimiter;
    }

    /** The same per-IP limit as brand and buyer logins (one shared counter). */
    @PostMapping("/api/admin/login")
    AdminSessionResponse login(@RequestBody CredentialsRequest body, HttpServletRequest request,
            HttpServletResponse response) {
        attemptLimiter.check(request);
        AdminAuthService.AuthenticatedAdmin admin = service.login(body.email(), body.password());
        sessionLogin.login(request, response, new SessionAccount(AccountType.ADMIN, admin.id(), admin.email()));
        return new AdminSessionResponse(admin.email());
    }

    @PostMapping("/api/admin/logout")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    void logout(HttpServletRequest request) {
        sessionLogin.logout(request);
    }
}
