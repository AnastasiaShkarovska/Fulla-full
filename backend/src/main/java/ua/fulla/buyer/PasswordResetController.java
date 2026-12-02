package ua.fulla.buyer;

import jakarta.servlet.http.HttpServletRequest;
import jakarta.validation.Valid;
import jakarta.validation.constraints.NotBlank;
import org.springframework.http.HttpStatus;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;
import ua.fulla.common.AttemptLimiter;
import ua.fulla.common.PasswordLength;
import ua.fulla.common.StrictEmail;

/**
 * Password reset of a buyer by a 6-digit code (api.md §2.3; DEMO: no email is sent). Public, CSRF
 * on; both endpoints count toward the login attempt limit of the IP (429), like every password
 * guess.
 */
@RestController
class PasswordResetController {

    /** POST /api/buyer/password-reset/request: the email of the account. */
    record ResetRequest(@StrictEmail String email) {}

    /** The answer: the code in DEMO mode for an existing account, otherwise {@code null}. */
    record ResetRequested(String demoCode) {}

    /** POST /api/buyer/password-reset/confirm: the email of step 1, the code and the new password. */
    record ConfirmRequest(@StrictEmail String email, @NotBlank String code, @PasswordLength String newPassword) {

        @Override
        public String toString() {
            return "ConfirmRequest[email=" + email + ", code=***, newPassword=***]";
        }
    }

    private final PasswordResetService service;
    private final AttemptLimiter attemptLimiter;

    PasswordResetController(PasswordResetService service, AttemptLimiter attemptLimiter) {
        this.service = service;
        this.attemptLimiter = attemptLimiter;
    }

    /** Always {@code 200}; without DEMO mode the answer never says whether the email has an account. */
    @PostMapping("/api/buyer/password-reset/request")
    ResetRequested requestReset(@Valid @RequestBody ResetRequest body, HttpServletRequest request) {
        attemptLimiter.check(request);
        return new ResetRequested(service.requestReset(body.email()).orElse(null));
    }

    /** {@code 204}: the password is changed and every session of the buyer has ended. */
    @PostMapping("/api/buyer/password-reset/confirm")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    void confirmReset(@Valid @RequestBody ConfirmRequest body, HttpServletRequest request) {
        attemptLimiter.check(request);
        service.confirmReset(body.email(), body.code(), body.newPassword());
    }
}
