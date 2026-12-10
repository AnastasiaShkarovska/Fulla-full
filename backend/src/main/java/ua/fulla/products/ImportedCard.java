package ua.fulla.products;

import java.util.List;
import java.util.UUID;

/**
 * A card from the dev-only demo import (ADR-0014), already cleaned by the importer:
 * name ≤ 100 chars, price 1…1 000 000 UAH, {@code https://} photo URL, plain-text description.
 * {@code available = false} keeps (or puts) the card in Draft (T-15).
 */
public record ImportedCard(
        UUID sourceId,
        UUID sourceBrandId,
        String externalId,
        String name,
        int priceUah,
        String photoUrl,
        String productUrl,
        boolean available,
        List<ProductSize> sizes,
        List<ProductColor> colors,
        String material,
        String description,
        /** ADR-0019: guessed by CategoryClassifier from the source's data and the name. */
        ProductCategory category,
        /** The page the item was read from (sitemap URL or product URL); null when unknown. */
        String pageUrl,
        /** That page's {@code <lastmod>} / {@code updated_at} as the site gave it, or null. */
        String lastmod,
        /** Who the item is for, guessed by GenderClassifier from the source's data, URL and name. */
        ProductGender gender,
        /**
         * {@code g:<id>} when the source product was split into one card per colour (ModelKeys);
         * null otherwise (the card's name may still give it an {@code n:} key).
         */
        String modelKey) {

    /** A card that is no colour of a split source product. */
    public ImportedCard(UUID sourceId, UUID sourceBrandId, String externalId, String name, int priceUah,
            String photoUrl, String productUrl, boolean available, List<ProductSize> sizes,
            List<ProductColor> colors, String material, String description, ProductCategory category,
            String pageUrl, String lastmod, ProductGender gender) {
        this(sourceId, sourceBrandId, externalId, name, priceUah, photoUrl, productUrl, available, sizes, colors,
            material, description, category, pageUrl, lastmod, gender, null);
    }

    /** A card without crawl data (one-shot imports and tests). */
    public ImportedCard(UUID sourceId, UUID sourceBrandId, String externalId, String name, int priceUah,
            String photoUrl, String productUrl, boolean available, List<ProductSize> sizes,
            List<ProductColor> colors, String material, String description, ProductCategory category,
            ProductGender gender) {
        this(sourceId, sourceBrandId, externalId, name, priceUah, photoUrl, productUrl, available, sizes, colors,
            material, description, category, null, null, gender, null);
    }
}
