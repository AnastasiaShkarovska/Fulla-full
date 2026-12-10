package ua.fulla.buyer;

import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import jakarta.validation.Valid;
import jakarta.validation.constraints.NotBlank;
import org.springframework.http.HttpStatus;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.PatchMapping;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;
import ua.fulla.buyer.BuyerAuthController.MeResponse;
import ua.fulla.common.AccountSessions;
import ua.fulla.common.AttemptLimiter;
import ua.fulla.common.BirthDate;
import ua.fulla.common.DisplayName;
import ua.fulla.common.OptionalEmail;
import ua.fulla.common.OptionalPhone;
import ua.fulla.common.PasswordLength;
import ua.fulla.common.SessionAccount;
import ua.fulla.common.SessionLogin;

/** The buyer edits their own data on /account/profile (api.md §2.3). ROLE_BUYER and CSRF (SecurityConfig). */
@RestController
class BuyerProfileController {

    /**
     * PATCH /api/me/profile, fields in form order. All data fields are sent every time: a
     * blank or null email / phone removes it (one must stay); a null or blank date of birth
     * ({@code YYYY-MM-DD}) clears it (ADR-0027). {@code currentPassword} only when the email or phone changes.
     */
    record ProfileRequest(
            @DisplayName(required = true) String name,
            @OptionalEmail String email,
            @OptionalPhone String phone,
            @BirthDate String birthDate,
            String currentPassword) {

        @Override
        public String toString() {
            return "ProfileRequest[name=" + name + ", email=" + email + ", phone=" + phone + ", birthDate="
                + birthDate + ", currentPassword=***]";
        }
    }

    /** POST /api/me/password: the new password has the registration rules. */
    record PasswordRequest(@NotBlank String currentPassword, @PasswordLength String newPassword) {

        @Override
        public String toString() {
            return "PasswordRequest[currentPassword=***, newPassword=***]";
        }
    }

    private final BuyerProfileService service;
    private final SessionLogin sessionLogin;
    private final AccountSessions accountSessions;
    private final AttemptLimiter attemptLimiter;
    private final FavoritesService favorites;

    BuyerProfileController(BuyerProfileService service, SessionLogin sessionLogin,
            AccountSessions accountSessions, AttemptLimiter attemptLimiter, FavoritesService favorites) {
        this.service = service;
        this.sessionLogin = sessionLogin;
        this.accountSessions = accountSessions;
        this.attemptLimiter = attemptLimiter;
        this.favorites = favorites;
    }

    /** Saves the data; the session keeps going and now carries the new login (GET /api/session). */
    @PatchMapping("/api/me/profile")
    MeResponse updateProfile(@AuthenticationPrincipal SessionAccount principal,
            @Valid @RequestBody ProfileRequest body, HttpServletRequest request, HttpServletResponse response) {
        if (body.currentPassword() != null && !body.currentPassword().isEmpty()) {
            // Every password guess counts, like at login.
            attemptLimiter.check(request);
        }
        BuyerAccount buyer = service.updateProfile(principal.accountId(), body.name(), body.email(), body.phone(),
            body.birthDate(), body.currentPassword());
        sessionLogin.updatePrincipal(request, response,
            new SessionAccount(SessionAccount.AccountType.BUYER, buyer.id(), buyer.login()));
        return MeResponse.of(buyer, favorites.limit(buyer.id()));
    }

    /** New password; every other session of this buyer ends, this one stays. */
    @PostMapping("/api/me/password")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    void changePassword(@AuthenticationPrincipal SessionAccount principal,
            @Valid @RequestBody PasswordRequest body, HttpServletRequest request) {
        attemptLimiter.check(request);
        service.changePassword(principal.accountId(), body.currentPassword(), body.newPassword());
        accountSessions.endOthers(SessionAccount.AccountType.BUYER, principal.accountId(),
            request.getSession(false));
    }
}
