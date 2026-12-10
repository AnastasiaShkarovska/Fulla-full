package ua.fulla.tryon;

import java.time.Duration;
import org.springframework.boot.context.properties.ConfigurationProperties;
import org.springframework.boot.context.properties.bind.DefaultValue;

/**
 * {@code fulla.tryon.*} (ADR-0030). Which provider makes the picture:
 * <ul>
 *   <li>{@code demo} (default) — the buyer's photo and the product's side by side, no network;</li>
 *   <li>{@code huggingface} — a free public Hugging Face Space (for testing only), needs
 *       {@code HF_TOKEN};</li>
 *   <li>{@code fal} — the paid external service behind {@link ExternalTryOnProvider}, needs
 *       {@code FULLA_TRYON_API_URL} and {@code FULLA_TRYON_API_KEY}.</li>
 * </ul>
 * A provider whose secrets are missing falls back to the demo. Secrets come from the environment
 * only, never from a committed file, and are never logged.
 *
 * @param provider demo | huggingface | fal
 * @param apiUrl   the paid service's endpoint (https); empty = off
 * @param apiKey   its secret key; empty = off
 * @param hfToken  the Hugging Face access token ({@code HF_TOKEN}); empty = off
 * @param timeout  how long one try-on may take in all (a free Space may have a queue)
 */
@ConfigurationProperties("fulla.tryon")
record TryOnProperties(
        @DefaultValue("demo") String provider,
        @DefaultValue("") String apiUrl,
        @DefaultValue("") String apiKey,
        @DefaultValue("") String hfToken,
        @DefaultValue("120s") Duration timeout) {

    static final String DEMO = "demo";
    static final String HUGGING_FACE = "huggingface";
    static final String FAL = "fal";

    boolean externalEnabled() {
        return !blank(apiUrl) && !blank(apiKey);
    }

    boolean huggingFaceEnabled() {
        return !blank(hfToken);
    }

    private static boolean blank(String value) {
        return value == null || value.isBlank();
    }

    /** The secrets never reach a log through toString(). */
    @Override
    public String toString() {
        return "TryOnProperties[provider=" + provider + ", apiUrl=" + apiUrl + ", apiKey="
            + (blank(apiKey) ? "" : "***") + ", hfToken=" + (blank(hfToken) ? "" : "***") + ", timeout=" + timeout
            + "]";
    }
}
