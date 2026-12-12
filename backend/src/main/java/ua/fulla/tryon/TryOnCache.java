package ua.fulla.tryon;

import java.time.Instant;
import java.util.LinkedHashMap;
import java.util.Map;
import java.util.UUID;
import org.springframework.stereotype.Component;

/**
 * The last real try-on pictures (ADR-0030), so the same buyer + product + photo never runs the
 * model twice. In memory only (gone after a restart, never in the database), at most
 * {@link #MAX_ENTRIES}, the least recently used dropped first. A new photo makes a new key; a
 * deleted or replaced photo drops all the buyer's pictures at once.
 */
@Component
class TryOnCache {

    static final int MAX_ENTRIES = 50;

    /**
     * {@code baseProductId} = «Доповни образ»: the picture of {@code productId} put on the picture
     * of {@code baseProductId} (null = one product on the photo; a pair has its own key).
     * {@code garmentType} null = no type (only the demo makes those, and it is not cached);
     * {@code version} = the provider's settings, so better settings make the pictures again.
     */
    record Key(UUID buyerId, UUID baseProductId, UUID productId, Instant photoUploadedAt, GarmentType garmentType,
            String version) {

        /** One product on the buyer's photo ({@code baseProductId} null). */
        Key(UUID buyerId, UUID productId, Instant photoUploadedAt, GarmentType garmentType, String version) {
            this(buyerId, null, productId, photoUploadedAt, garmentType, version);
        }
    }

    private final Map<Key, TryOnProvider.Result> entries = new LinkedHashMap<>(16, 0.75f, true) {
        @Override
        protected boolean removeEldestEntry(Map.Entry<Key, TryOnProvider.Result> eldest) {
            return size() > MAX_ENTRIES;
        }
    };

    synchronized TryOnProvider.Result get(Key key) {
        return entries.get(key);
    }

    synchronized void put(Key key, TryOnProvider.Result result) {
        entries.put(key, result);
    }

    /**
     * Forgets the picture of this buyer and product alone (not the pairs), whatever photo or type it was made with
     * (e.g. a dress tried on as a top before the garment types existed).
     */
    synchronized void evict(UUID buyerId, UUID productId) {
        entries.keySet().removeIf(key -> key.buyerId().equals(buyerId) && key.productId().equals(productId)
            && key.baseProductId() == null);
    }

    /** Forgets the picture of this pair (base + addon), whatever photo or type it was made with. */
    synchronized void evictPair(UUID buyerId, UUID baseProductId, UUID productId) {
        entries.keySet().removeIf(key -> key.buyerId().equals(buyerId) && key.productId().equals(productId)
            && baseProductId.equals(key.baseProductId()));
    }

    /** Forgets every picture of this buyer (their photo was deleted or replaced). */
    synchronized void evictBuyer(UUID buyerId) {
        entries.keySet().removeIf(key -> key.buyerId().equals(buyerId));
    }

    synchronized int size() {
        return entries.size();
    }
}
