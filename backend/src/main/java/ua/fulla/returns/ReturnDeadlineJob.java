package ua.fulla.returns;

import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.context.annotation.Configuration;
import org.springframework.scheduling.annotation.EnableScheduling;
import org.springframework.scheduling.annotation.Scheduled;

/**
 * The deadlines of returns (ADR-0034), every {@code fulla.returns.job-interval}: a request the
 * brand has not answered for 3 days goes to DISPUTE; rejected, refunded and exchanged requests
 * close after 14 days. Only while checkout is on.
 */
@Configuration
@EnableScheduling
@ConditionalOnProperty(name = "fulla.checkout.enabled", havingValue = "true")
class ReturnDeadlineJob {

    private final ReturnService returns;

    ReturnDeadlineJob(ReturnService returns) {
        this.returns = returns;
    }

    @Scheduled(fixedDelayString = "${fulla.returns.job-interval:PT10M}", initialDelayString = "PT1M")
    void run() {
        returns.runDeadlines();
    }
}
