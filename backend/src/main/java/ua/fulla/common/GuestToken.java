package ua.fulla.common;

import jakarta.servlet.http.Cookie;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import java.time.Duration;
import java.util.Optional;
import java.util.UUID;
import org.springframework.http.HttpHeaders;
import org.springframework.http.ResponseCookie;
import org.springframework.stereotype.Component;

/**
 * The {@code FULLA_CART} cookie (ADR-0029): a random token that finds a guest's cart and lets
 * the same browser see the orders it placed as a guest. Set only by the first «В кошик», never
 * just for visiting the site. HttpOnly, SameSite=Lax, 30 days; holds nothing but the token.
 */
@Component
public class GuestToken {

    public static final String COOKIE = "FULLA_CART";
    private static final Duration MAX_AGE = Duration.ofDays(30);

    public Optional<UUID> read(HttpServletRequest request) {
        Cookie[] cookies = request.getCookies();
        if (cookies == null) {
            return Optional.empty();
        }
        for (Cookie cookie : cookies) {
            if (COOKIE.equals(cookie.getName())) {
                try {
                    return Optional.of(UUID.fromString(cookie.getValue()));
                } catch (IllegalArgumentException notAToken) {
                    return Optional.empty();
                }
            }
        }
        return Optional.empty();
    }

    /** The browser's token, or a new one sent with this response. */
    public UUID getOrCreate(HttpServletRequest request, HttpServletResponse response) {
        return read(request).orElseGet(() -> {
            UUID token = UUID.randomUUID();
            ResponseCookie cookie = ResponseCookie.from(COOKIE, token.toString())
                .httpOnly(true)
                .secure(request.isSecure())
                .sameSite("Lax")
                .path("/")
                .maxAge(MAX_AGE)
                .build();
            response.addHeader(HttpHeaders.SET_COOKIE, cookie.toString());
            return token;
        });
    }
}
