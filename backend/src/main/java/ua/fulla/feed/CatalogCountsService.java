package ua.fulla.feed;

import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.util.Collections;
import java.util.LinkedHashMap;
import java.util.Map;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.stereotype.Service;
import ua.fulla.products.ProductCategory;
import ua.fulla.products.ProductGender;

/**
 * The counters of «Каталог» in the buyer header: the Published cards per category in each
 * section. Like {@code GET /api/feed/categories}, a section holds only its own gender (unisex
 * cards are in neither). Read at most once per {@link #TTL} for every visitor: the counters may
 * lag a few minutes behind a publish, which the menu does not mind.
 */
@Service
class CatalogCountsService {

    static final Duration TTL = Duration.ofMinutes(5);

    /** {@code { women: {category: n}, men: {...} }}, the categories in the fixed order (ADR-0019), only n > 0. */
    record CatalogCounts(Map<String, Integer> women, Map<String, Integer> men) {}

    private record Cached(Instant until, CatalogCounts counts) {}

    private final FeedRepository repository;
    private final Clock clock;
    private volatile Cached cached = new Cached(Instant.MIN, null);

    @Autowired
    CatalogCountsService(FeedRepository repository) {
        this(repository, Clock.systemUTC());
    }

    CatalogCountsService(FeedRepository repository, Clock clock) {
        this.repository = repository;
        this.clock = clock;
    }

    CatalogCounts counts() {
        Instant now = clock.instant();
        Cached current = cached;
        if (current.counts() != null && now.isBefore(current.until())) {
            return current.counts();
        }
        CatalogCounts fresh = read();
        cached = new Cached(now.plus(TTL), fresh);
        return fresh;
    }

    private CatalogCounts read() {
        Map<ProductCategory, Integer> women = new java.util.EnumMap<>(ProductCategory.class);
        Map<ProductCategory, Integer> men = new java.util.EnumMap<>(ProductCategory.class);
        for (FeedRepository.CategoryGenderCount row : repository.publishedCategoryGenderCounts()) {
            ProductCategory category = ProductCategory.fromKey(row.category()).orElse(ProductCategory.OTHER);
            ProductGender gender = ProductGender.fromKey(row.gender()).orElse(ProductGender.UNISEX);
            if (gender == ProductGender.WOMEN) {
                women.merge(category, row.count(), Integer::sum);
            } else if (gender == ProductGender.MEN) {
                men.merge(category, row.count(), Integer::sum);
            }
        }
        return new CatalogCounts(byKey(women), byKey(men));
    }

    /** The enum order is the fixed display order; JSON keys are the category keys. */
    private static Map<String, Integer> byKey(Map<ProductCategory, Integer> counts) {
        Map<String, Integer> out = new LinkedHashMap<>();
        counts.forEach((category, n) -> out.put(category.key(), n));
        return Collections.unmodifiableMap(out);
    }
}
