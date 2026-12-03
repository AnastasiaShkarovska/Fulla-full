package ua.fulla.delivery;

import java.time.Duration;
import org.springframework.boot.context.properties.ConfigurationProperties;
import org.springframework.boot.context.properties.bind.DefaultValue;

/**
 * {@code fulla.nova-poshta.*} (ADR-0029). Without an API key (env {@code NOVA_POSHTA_API_KEY})
 * the city and branch search answers from a small built-in list (development and tests).
 */
@ConfigurationProperties("fulla.nova-poshta")
record NovaPoshtaProperties(
        @DefaultValue("") String apiKey,
        @DefaultValue("https://api.novaposhta.ua/v2.0/json/") String apiUrl,
        @DefaultValue("5s") Duration timeout,
        @DefaultValue("120") int maxRequestsPerMinute) {

    boolean useMock() {
        return apiKey == null || apiKey.isBlank();
    }
}
