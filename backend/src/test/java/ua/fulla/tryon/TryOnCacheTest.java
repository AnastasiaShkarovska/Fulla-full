package ua.fulla.tryon;

import static org.assertj.core.api.Assertions.assertThat;

import java.time.Instant;
import java.util.UUID;
import org.junit.jupiter.api.Test;

/** The in-memory try-on cache (ADR-0030): one picture per buyer + product + photo + garment type. */
class TryOnCacheTest {

    final TryOnProvider.Result picture = new TryOnProvider.Result("image/png", new byte[] {1});

    @Test
    void evictingAPairForgetsItsPicturesWhateverTheTypeAndKeepsOthers() {
        TryOnCache cache = new TryOnCache();
        UUID buyer = UUID.randomUUID();
        UUID dress = UUID.randomUUID();
        UUID shirt = UUID.randomUUID();
        Instant photo = Instant.parse("2026-12-10T10:00:00Z");
        var dressAsTop = new TryOnCache.Key(buyer, dress, photo, GarmentType.UPPER, "v1");
        var shirtKey = new TryOnCache.Key(buyer, shirt, photo, GarmentType.UPPER, "v1");
        cache.put(dressAsTop, picture);
        cache.put(shirtKey, picture);

        // The same product as a dress is another key: the top picture is never answered for it.
        assertThat(cache.get(new TryOnCache.Key(buyer, dress, photo, GarmentType.FULL, "v1"))).isNull();

        // New settings of the provider (a new version) make the picture again.
        assertThat(cache.get(new TryOnCache.Key(buyer, shirt, photo, GarmentType.UPPER, "v2"))).isNull();

        cache.evict(buyer, dress);
        assertThat(cache.get(dressAsTop)).isNull();
        assertThat(cache.get(shirtKey)).isSameAs(picture);
        cache.evictBuyer(buyer);
        assertThat(cache.size()).isZero();
    }
}
