package ua.fulla.common;

import java.time.Duration;
import org.springframework.boot.context.properties.ConfigurationProperties;
import org.springframework.boot.context.properties.bind.DefaultValue;
import org.springframework.http.HttpStatus;

/**
 * {@code fulla.checkout.*} (ADR-0029): purchases on the platform. Off by default; then every
 * new endpoint answers {@code 404 NOT_FOUND} as if it did not exist and the UI shows nothing new.
 *
 * @param enabled            the feature flag (env {@code FULLA_CHECKOUT_ENABLED})
 * @param reservationTtl     how long an order waiting for card payment holds the stock
 * @param maxOrdersPerMinute order creations per IP address and minute; above it → 429
 * @param publicBaseUrl      the address buyers open (return pages of the payment provider)
 */
@ConfigurationProperties("fulla.checkout")
public record CheckoutProperties(
        @DefaultValue("false") boolean enabled,
        @DefaultValue("15m") Duration reservationTtl,
        @DefaultValue("5") int maxOrdersPerMinute,
        @DefaultValue("http://localhost:5173") String publicBaseUrl) {

    /** Every checkout endpoint starts with this: with the flag off it does not exist. */
    public void requireEnabled() {
        if (!enabled) {
            throw new ApiException(HttpStatus.NOT_FOUND, ErrorCode.NOT_FOUND, "No such resource");
        }
    }
}
