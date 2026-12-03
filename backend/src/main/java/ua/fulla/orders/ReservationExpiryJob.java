package ua.fulla.orders;

import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.context.annotation.Configuration;
import org.springframework.scheduling.annotation.EnableScheduling;
import org.springframework.scheduling.annotation.Scheduled;

/**
 * Every minute: card orders unpaid 15 minutes after they were placed give their stock back
 * (ADR-0029). Only while checkout is on.
 */
@Configuration
@EnableScheduling
@ConditionalOnProperty(name = "fulla.checkout.enabled", havingValue = "true")
class ReservationExpiryJob {

    private final OrderService orders;

    ReservationExpiryJob(OrderService orders) {
        this.orders = orders;
    }

    @Scheduled(fixedDelayString = "${fulla.checkout.expiry-check-interval:60s}", initialDelayString = "30s")
    void releaseExpired() {
        orders.releaseExpired();
    }
}
