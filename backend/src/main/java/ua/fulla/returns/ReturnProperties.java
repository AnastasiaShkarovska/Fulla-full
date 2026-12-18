package ua.fulla.returns;

import java.time.Duration;
import org.springframework.boot.context.properties.ConfigurationProperties;
import org.springframework.boot.context.properties.bind.DefaultValue;

/**
 * {@code fulla.returns.*} (ADR-0034).
 *
 * @param windowDays           days after delivery during which a request can be made
 * @param brandResponseDays    a request the brand has not answered for this long goes to DISPUTE
 * @param closeAfterDays       REJECTED, REFUNDED and EXCHANGE_SHIPPED close after this long
 * @param maxRequestsPerMinute new requests per buyer and minute; above it → 429
 * @param jobInterval          how often the deadlines job runs
 */
@ConfigurationProperties("fulla.returns")
record ReturnProperties(
        @DefaultValue("14") int windowDays,
        @DefaultValue("3") int brandResponseDays,
        @DefaultValue("14") int closeAfterDays,
        @DefaultValue("3") int maxRequestsPerMinute,
        @DefaultValue("PT10M") Duration jobInterval) {}
