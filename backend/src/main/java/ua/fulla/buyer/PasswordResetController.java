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
 * Password reset of a buyer by email (api.md §2.3, ADR-0026). Public, CSRF on; both endpoints
 * count toward the login attempt limit of the IP (429), like every password guess.
 */
@RestController
class PasswordResetController {

    /** POST /api/buyer/password-reset: the email of the account. */
    record ResetRequest(@StrictEmail String email) {}

    /** POST /api/buyer/password-reset/confirm: the token of the link and the new password. */
    record ConfirmRequest(@NotBlank String token, @PasswordLength String newPassword) {

        @Override
        public String toString() {
            return "ConfirmRequest[token=***, newPassword=***]";
        }
    }

    private final PasswordResetService service;
    private final AttemptLimiter attemptLimiter;

    PasswordResetController(PasswordResetService service, AttemptLimiter attemptLimiter) {
        this.service = service;
        this.attemptLimiter = attemptLimiter;
    }

    /** Always {@code 204}, whether or not the email has an account (it is never revealed). */
    @PostMapping("/api/buyer/password-reset")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    void requestReset(@Valid @RequestBody ResetRequest body, HttpServletRequest request) {
        attemptLimiter.check(request);
        service.requestReset(body.email());
    }

    /** {@code 204}: the password is changed and every session of the buyer has ended. */
    @PostMapping("/api/buyer/password-reset/confirm")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    void confirmReset(@Valid @RequestBody ConfirmRequest body, HttpServletRequest request) {
        attemptLimiter.check(request);
        service.confirmReset(body.token(), body.newPassword());
    }
}
