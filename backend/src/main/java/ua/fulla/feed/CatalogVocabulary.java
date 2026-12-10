package ua.fulla.feed;

import java.util.Set;
import java.util.stream.Collectors;
import org.springframework.stereotype.Service;

/**
 * The catalogue's own words for other features (a feature uses another only through its
 * service, CLAUDE.md §3.1): which brand keys and colour keys exist. Used by the buyer's
 * «Твій стиль» (StylePreferencesService) to accept only known values.
 */
@Service
public class CatalogVocabulary {

    private final BrandListRepository brands;

    CatalogVocabulary(BrandListRepository brands) {
        this.brands = brands;
    }

    /** The keys of the brands {@code GET /api/brands} lists now (brands with Published cards). */
    public Set<String> brandKeys() {
        return brands.listWithPublishedCards().stream()
            .map(row -> BrandKey.of(row.name()))
            .collect(Collectors.toUnmodifiableSet());
    }

    /** A colour of the «Колір» filter (white, black, …, light-blue, navy, …, metallic). */
    public boolean isColorKey(String key) {
        return key != null && ColorFamily.KEYS.contains(key);
    }
}
