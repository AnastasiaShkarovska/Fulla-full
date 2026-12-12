package ua.fulla.products;

import java.util.List;
import java.util.UUID;

/**
 * A card a brand imports from its own verified site (ADR-0017), already cleaned by the importer:
 * name ≤ 100 chars, price 1…1 000 000 UAH, {@code https://} photo URL, plain-text texts.
 * {@code externalId} is the product URL path (unique per brand); {@code sourceUrl} is where the
 * item was read (feed, {@code products.json} or the product page).
 */
public record BrandImportedCard(
        UUID brandId,
        String externalId,
        String sourceUrl,
        String name,
        int priceUah,
        String photoUrl,
        String productUrl,
        List<ProductSize> sizes,
        List<ProductColor> colors,
        String material,
        String description,
        /** ADR-0019: guessed by CategoryClassifier; not applied over a category the brand chose. */
        ProductCategory category,
        /** Guessed by GenderClassifier; not applied over a gender the brand chose. */
        ProductGender gender,
        /** The site's price before its sale (Shopify compare_at_price, a feed's old price); null when none. */
        Integer oldPriceUah) {

    public BrandImportedCard {
        sizes = List.copyOf(sizes);
        colors = List.copyOf(colors);
        if (oldPriceUah != null && oldPriceUah <= priceUah) {
            oldPriceUah = null;
        }
    }

    /** A card without an old price. */
    public BrandImportedCard(UUID brandId, String externalId, String sourceUrl, String name, int priceUah,
            String photoUrl, String productUrl, List<ProductSize> sizes, List<ProductColor> colors, String material,
            String description, ProductCategory category, ProductGender gender) {
        this(brandId, externalId, sourceUrl, name, priceUah, photoUrl, productUrl, sizes, colors, material,
            description, category, gender, null);
    }

    /** What storing one imported item did. */
    public enum Result {
        CREATED,
        UPDATED,
        UNCHANGED,
        /** A new item that was not stored (sold out, or the brand name is missing). */
        NOT_CREATED
    }
}
