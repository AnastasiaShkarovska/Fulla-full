package ua.fulla.buyer;

import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import jakarta.validation.Valid;
import java.time.Instant;
import java.util.UUID;
import org.springframework.http.HttpStatus;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;
import ua.fulla.buyer.BuyerAuthService.RegisteredBuyer;
import ua.fulla.common.AttemptLimiter;
import ua.fulla.common.PasswordLength;
import ua.fulla.common.SessionAccount;
import ua.fulla.common.SessionAccount.AccountType;
import ua.fulla.common.SessionLogin;
import ua.fulla.common.BuyerLogin;
import ua.fulla.common.DisplayName;

/** Buyer register / login / logout / me (api.md §2.3, US-02, US-03). */
@RestController
class BuyerAuthController {

    /**
     * US-02, ADR-0016: the fields in form order — the required name, «Email або номер телефону»
     * (one field; the server decides which it is and normalizes it), the password.
     */
    record RegisterRequest(
            @DisplayName(required = true) String name,
            @BuyerLogin String login,
            @PasswordLength String password) {

        // Never print the password, e.g. if the record ends up in a log line.
        @Override
        public String toString() {
            return "RegisterRequest[name=" + name + ", login=" + login + ", password=***]";
        }
    }

    /** The new session: the email or the phone (the other one null) and the name, if given. */
    record BuyerSessionResponse(String email, String phone, String name) {}

    /**
     * Login (US-03, ADR-0018): «Ваше імʼя», «Email або номер телефону», password. Not
     * {@code @Valid}: the service checks login → password → name and answers 401 with the first
     * failing field.
     */
    record LoginRequest(String name, String login, String password) {

        @Override
        public String toString() {
            return "LoginRequest[name=" + name + ", login=" + login + ", password=***]";
        }
    }

    /**
     * GET /api/buyer/me (and the answer of PATCH /api/me/profile). {@code favoritesLimit}: how
     * many products «Вподобане» may hold now (ADR-0012: 120, 220 with FULLA+).
     */
    record MeResponse(UUID id, String name, String email, String phone, String birthDate, Instant createdAt,
            int favoritesLimit) {

        static MeResponse of(BuyerAccount buyer, int favoritesLimit) {
            return new MeResponse(buyer.id(), buyer.displayName(), buyer.email(), buyer.phone(),
                buyer.birthDate() == null ? null : buyer.birthDate().toString(),
                buyer.createdAt(), favoritesLimit);
        }
    }

    private final BuyerAuthService service;
    private final SessionLogin sessionLogin;
    private final AttemptLimiter attemptLimiter;
    private final FavoritesService favorites;

    BuyerAuthController(BuyerAuthService service, SessionLogin sessionLogin, AttemptLimiter attemptLimiter,
            FavoritesService favorites) {
        this.service = service;
        this.sessionLogin = sessionLogin;
        this.attemptLimiter = attemptLimiter;
        this.favorites = favorites;
    }

    /** Register = create + log in with ROLE_BUYER (ADR-0006); any earlier login in this browser is replaced. */
    @PostMapping("/api/buyer/register")
    @ResponseStatus(HttpStatus.CREATED)
    BuyerSessionResponse register(@Valid @RequestBody RegisterRequest body,
            HttpServletRequest request, HttpServletResponse response) {
        attemptLimiter.check(request);
        RegisteredBuyer buyer = service.register(body.login(), body.password(), body.name());
        // The session principal carries the login (GET /api/session «email» is the phone for a
        // phone account).
        sessionLogin.login(request, response, new SessionAccount(AccountType.BUYER, buyer.buyerId(), buyer.login()));
        return new BuyerSessionResponse(buyer.email(), buyer.phone(), buyer.name());
    }

    /** US-03: a new buyer session (any earlier login in this browser, also a brand's, is replaced). */
    @PostMapping("/api/buyer/login")
    BuyerSessionResponse login(@RequestBody LoginRequest body, HttpServletRequest request,
            HttpServletResponse response) {
        attemptLimiter.check(request);
        BuyerAccount buyer = service.login(body.name(), body.login(), body.password());
        sessionLogin.login(request, response, new SessionAccount(AccountType.BUYER, buyer.id(), buyer.login()));
        return new BuyerSessionResponse(buyer.email(), buyer.phone(), buyer.displayName());
    }

    /** US-03: ends the buyer session; the favourites stay on the server. ROLE_BUYER (SecurityConfig). */
    @PostMapping("/api/buyer/logout")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    void logout(HttpServletRequest request) {
        sessionLogin.logout(request);
    }

    /** The buyer of the session (the profile page /account). ROLE_BUYER (SecurityConfig). */
    @GetMapping("/api/buyer/me")
    MeResponse me(@AuthenticationPrincipal SessionAccount principal) {
        BuyerAccount buyer = service.me(principal.accountId());
        return MeResponse.of(buyer, favorites.limit(buyer.id()));
    }
}
