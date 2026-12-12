package ua.fulla.buyer;

import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.util.List;
import java.util.UUID;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * A logged-in buyer's liked and skipped products (ADR-0031 п. 3): they stay out of the feed for
 * {@link #REPEAT_AFTER} on every device. Times in the future are taken as now; older than
 * REPEAT_AFTER are dropped, and the buyer's expired rows are deleted on every write.
 */
@Service
public class SwipeHistoryService {

    /** ADR-0031 (feedRules.ts repeatAfterDays): a swiped product comes back after 14 days. */
    static final Duration REPEAT_AFTER = Duration.ofDays(14);
    static final int MAX_PER_REQUEST = 500;

    private final SwipeHistoryRepository repository;
    private final Clock clock;

    @Autowired
    SwipeHistoryService(SwipeHistoryRepository repository) {
        this(repository, Clock.systemUTC());
    }

    SwipeHistoryService(SwipeHistoryRepository repository, Clock clock) {
        this.repository = repository;
        this.clock = clock;
    }

    List<SwipeHistoryRepository.Swipe> list(UUID buyerId) {
        return repository.since(buyerId, clock.instant().minus(REPEAT_AFTER));
    }

    /** «Для тебе» (feed.RecommendationsService): the products liked or skipped in the last 14 days. */
    public List<UUID> swipedIds(UUID buyerId) {
        return list(buyerId).stream().map(SwipeHistoryRepository.Swipe::productId).toList();
    }

    /** «Щасливий свайп» (feed.LuckyService): how many products the buyer swiped after {@code since}. */
    public int countSince(UUID buyerId, Instant since) {
        return repository.since(buyerId, since).size();
    }

    /** Adds the swipes (a later time wins) and returns all of the last 14 days. */
    @Transactional
    List<SwipeHistoryRepository.Swipe> add(UUID buyerId, List<SwipeHistoryRepository.Swipe> swipes) {
        Instant now = clock.instant();
        Instant oldest = now.minus(REPEAT_AFTER);
        List<SwipeHistoryRepository.Swipe> fresh = swipes.stream()
            .map(s -> new SwipeHistoryRepository.Swipe(s.productId(),
                s.swipedAt() == null || s.swipedAt().isAfter(now) ? now : s.swipedAt()))
            .filter(s -> s.swipedAt().isAfter(oldest))
            .toList();
        repository.forgetOlderThan(buyerId, oldest);
        repository.upsert(buyerId, fresh);
        return repository.since(buyerId, oldest);
    }

    void remove(UUID buyerId, UUID productId) {
        repository.delete(buyerId, productId);
    }
}
