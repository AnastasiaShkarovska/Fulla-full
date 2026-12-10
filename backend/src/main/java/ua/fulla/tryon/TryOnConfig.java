package ua.fulla.tryon;

import java.util.Locale;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.boot.context.properties.EnableConfigurationProperties;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;

/**
 * Chooses the try-on provider once at startup from {@code fulla.tryon.provider} (ADR-0030):
 * demo | huggingface | fal. A provider without its secrets, or an unknown name, is the demo.
 */
@Configuration
@EnableConfigurationProperties(TryOnProperties.class)
class TryOnConfig {

    private static final Logger log = LoggerFactory.getLogger(TryOnConfig.class);

    @Bean
    TryOnProvider tryOnProvider(TryOnProperties properties) {
        String name = properties.provider() == null ? "" : properties.provider().strip().toLowerCase(Locale.ROOT);
        switch (name) {
            case TryOnProperties.HUGGING_FACE -> {
                if (properties.huggingFaceEnabled()) {
                    log.info("Virtual try-on: free Hugging Face Spaces (testing only)");
                    return new HuggingFaceTryOnProvider(properties);
                }
                log.info("Virtual try-on: HF_TOKEN is not set, using the demo");
            }
            case TryOnProperties.FAL -> {
                if (properties.externalEnabled()) {
                    log.info("Virtual try-on: external service {}", properties.apiUrl());
                    return new ExternalTryOnProvider(properties);
                }
                log.info("Virtual try-on: FULLA_TRYON_API_URL / FULLA_TRYON_API_KEY are not set, using the demo");
            }
            case TryOnProperties.DEMO, "" -> { }
            default -> log.warn("Virtual try-on: unknown provider '{}', using the demo", name);
        }
        return new DemoTryOnProvider();
    }
}
