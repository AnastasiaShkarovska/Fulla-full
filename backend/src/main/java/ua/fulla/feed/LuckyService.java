package ua.fulla.feed;

import java.time.Duration;
import java.time.Instant;
import java.util.Optional;
import java.util.UUID;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import ua.fulla.buyer.SwipeHistoryService;
import ua.fulla.common.PlatformDiscounts;
import ua.fulla.products.VariantService;

/**
 * «Щасливий свайп» («Знижки й акції»): about once per 40–60 swipes of a registered buyer, the
 * next card becomes lucky — −10 % on that product for this buyer for 24 hours. The server
 * decides: the buyer's swipes since the last offer (buyer_swipes) against a threshold that looks
 * random but is fixed for each buyer and offer number, so asking again changes nothing. At most
 * one active offer per buyer; never for a card that can only be bought on the brand's site.
 * Paid by FULLA, so off while {@code fulla.platform-funded-discounts} is false (ADR-0033): no
 * new offers, and an earlier one is neither shown nor applied.
 */
@Service
public class LuckyService {

    public static final int PERCENT = 10;
    static final Duration LIFETIME = Duration.ofHours(24);
    static final int MIN_SWIPES = 40;
    static final int MAX_SWIPES = 60;

    /** {@code { productId, percent, expiresAt }}. */
    public record Offer(UUID productId, int percent, Instant expiresAt) {}

    private final LuckyRepository repository;
    private final SwipeHistoryService swipes;
    private final VariantService variants;
    private final PlatformDiscounts platform;

    LuckyService(LuckyRepository repository, SwipeHistoryService swipes, VariantService variants,
            PlatformDiscounts platform) {
        this.repository = repository;
        this.swipes = swipes;
        this.variants = variants;
        this.platform = platform;
    }

    /** 40…60: the swipes the buyer's offer number {@code n} needs (pseudo-random, stable). */
    static int threshold(UUID buyerId, int n) {
        int hash = (buyerId.toString() + ":" + n).hashCode();
        return MIN_SWIPES + Math.floorMod(hash * 0x9E3779B1, MAX_SWIPES - MIN_SWIPES + 1);
    }

    /** The buyer's active offer, if any (the feed, the cart and the order). */
    @Transactional(readOnly = true)
    public Optional<Offer> active(UUID buyerId) {
        if (!platform.enabled()) {
            return Optional.empty();
        }
        return repository.active(buyerId);
    }

    /**
     * After a like or a skip: the offer for the card about to be shown, if this swipe made one;
     * otherwise the active offer (maybe of another product) or empty.
     */
    @Transactional
    public Optional<Offer> next(UUID buyerId, UUID productId) {
        if (!platform.enabled()) {
            return Optional.empty();
        }
        repository.lockBuyer(buyerId);
        Optional<Offer> active = repository.active(buyerId);
        if (active.isPresent()) {
            return active;
        }
        Instant since = repository.lastCreatedAt(buyerId).orElse(Instant.EPOCH);
        int swiped = swipes.countSince(buyerId, since);
        if (swiped < threshold(buyerId, repository.count(buyerId)) || !variants.purchasable(productId)) {
            return Optional.empty();
        }
        repository.insert(buyerId, productId, PERCENT, Instant.now().plus(LIFETIME));
        return repository.active(buyerId);
    }

    /** The order used the buyer's offer for this product; false when it is no longer active. */
    @Transactional
    public boolean use(UUID buyerId, UUID productId, UUID orderId) {
        return repository.use(buyerId, productId, orderId);
    }
}
