package ua.fulla.rewards;

import java.time.Instant;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.boot.context.event.ApplicationReadyEvent;
import org.springframework.context.annotation.Configuration;
import org.springframework.context.event.EventListener;
import org.springframework.scheduling.annotation.EnableScheduling;
import org.springframework.scheduling.annotation.Scheduled;

/**
 * The scheduled jobs of the brand rewards (ADR-0037), in Kyiv time: «Бренд тижня» every Monday
 * at 00:00, the badges and levels every day at 00:10. At startup a missed day or Monday is made
 * up. Off with {@code fulla.rewards.jobs-enabled=false}.
 */
@Configuration
@EnableScheduling
@ConditionalOnProperty(name = "fulla.rewards.jobs-enabled", havingValue = "true", matchIfMissing = true)
class RewardJobs {

    private static final Logger log = LoggerFactory.getLogger(RewardJobs.class);

    private final RewardService rewards;

    RewardJobs(RewardService rewards) {
        this.rewards = rewards;
    }

    @Scheduled(cron = "0 0 0 * * MON", zone = "Europe/Kyiv")
    void brandOfWeek() {
        rewards.chooseBrandOfWeek(Instant.now());
    }

    @Scheduled(cron = "0 10 0 * * *", zone = "Europe/Kyiv")
    void daily() {
        rewards.recalculate(Instant.now());
    }

    @EventListener(ApplicationReadyEvent.class)
    void catchUp() {
        Instant now = Instant.now();
        try {
            if (rewards.weekMissing(now)) {
                rewards.chooseBrandOfWeek(now);
            }
            if (!rewards.counted(now)) {
                rewards.recalculate(now);
            }
        } catch (RuntimeException e) {
            // Never stop the app for rewards: the next scheduled run tries again.
            log.warn("Brand rewards catch-up failed: {}", e.toString());
        }
    }
}
