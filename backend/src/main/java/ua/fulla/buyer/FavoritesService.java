package ua.fulla.buyer;

import java.util.ArrayList;
import java.util.HashSet;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Set;
import java.util.UUID;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import ua.fulla.common.ApiException;
import ua.fulla.common.ErrorCode;
import ua.fulla.tryon.PlusService;

/**
 * «Вподобане» of a registered buyer (ADR-0012): merged by set union, at most
 * {@value #FAVORITES_LIMIT_ACCOUNT} products, {@value #FAVORITES_LIMIT_PLUS} with an active
 * FULLA+ (ADR-0030). The browser of a guest keeps at most 50 (FAVORITES_LIMIT_GUEST in
 * frontend/src/shared/favoritesLimit.ts). A buyer who cancelled FULLA+ keeps every product
 * saved; only adding waits until there are fewer than {@value #FAVORITES_LIMIT_ACCOUNT}.
 */
@Service
public class FavoritesService {

    /** The limits on the backend (the frontend repeats them in shared/favoritesLimit.ts). */
    static final int FAVORITES_LIMIT_ACCOUNT = 120;
    static final int FAVORITES_LIMIT_PLUS = 220;
    /** Request size cap (api.md §2.3, T-11). */
    static final int MAX_IDS_PER_REQUEST = 500;

    /** The full list after the write, and the new IDs that did not fit under the limit. */
    record Merge(List<UUID> productIds, List<UUID> skippedIds) {}

    private final FavoritesRepository repository;
    private final PlusService plus;

    FavoritesService(FavoritesRepository repository, PlusService plus) {
        this.repository = repository;
        this.plus = plus;
    }

    /** How many products this buyer may keep: 220 with an active FULLA+, else 120. */
    int limit(UUID buyerId) {
        return plus.isActive(buyerId) ? FAVORITES_LIMIT_PLUS : FAVORITES_LIMIT_ACCOUNT;
    }

    List<UUID> list(UUID buyerId) {
        return repository.list(buyerId);
    }

    /** «Для тебе» (feed.RecommendationsService): the buyer's liked products, oldest first. */
    /** {@code { productId, priceAtLikeUah, priceUah, dropUah }}. */
    record PriceDrop(UUID productId, int priceAtLikeUah, int priceUah, int dropUah) {}

    /** «Вподобане подешевшало»: the favourites that are cheaper now than at the like. */
    @Transactional(readOnly = true)
    List<PriceDrop> priceDrops(UUID buyerId) {
        return repository.priceDrops(buyerId).stream()
            .map(d -> new PriceDrop(d.productId(), d.priceAtLikeUah(), d.priceUah(), d.priceAtLikeUah() - d.priceUah()))
            .toList();
    }

    public List<UUID> likedIds(UUID buyerId) {
        return repository.list(buyerId);
    }

    /**
     * Removes one product (the heart, «Видалити» on /favorites, an undone like). Idempotent: a
     * product that is not saved changes nothing. Only the session buyer's row is touched.
     */
    @Transactional
    void remove(UUID buyerId, UUID productId) {
        repository.delete(buyerId, productId);
    }

    /**
     * The only add (a like, the merge after register/login, a retry). Unknown product IDs and
     * IDs already saved are ignored. New IDs are added in request order until the buyer has
     * their {@link #limit}; the rest come back as {@code skippedIds}. Over the limit (FULLA+
     * cancelled with more saved) nothing is removed and nothing new fits. When there was
     * something new but nothing fitted: {@code 409 FAVORITES_LIMIT_REACHED}, nothing changes.
     * The buyer's row is locked first, so parallel writes cannot pass the limit together.
     */
    @Transactional
    Merge add(UUID buyerId, List<UUID> requested) {
        repository.lockBuyer(buyerId);
        List<UUID> current = repository.list(buyerId);
        Set<UUID> saved = new HashSet<>(current);
        Set<UUID> known = new HashSet<>(repository.existingProducts(List.copyOf(new LinkedHashSet<>(requested))));

        List<UUID> fresh = new ArrayList<>();
        for (UUID id : new LinkedHashSet<>(requested)) {
            if (known.contains(id) && !saved.contains(id)) {
                fresh.add(id);
            }
        }
        int limit = limit(buyerId);
        int room = Math.max(0, limit - current.size());
        List<UUID> added = fresh.subList(0, Math.min(room, fresh.size()));
        List<UUID> skipped = fresh.subList(added.size(), fresh.size());
        if (!fresh.isEmpty() && added.isEmpty()) {
            throw new ApiException(HttpStatus.CONFLICT, ErrorCode.FAVORITES_LIMIT_REACHED,
                "favourites are full: at most " + limit + " products");
        }
        repository.insert(buyerId, added);
        return new Merge(repository.list(buyerId), List.copyOf(skipped));
    }
}
