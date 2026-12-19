package ua.fulla.products;

import java.time.Instant;
import java.util.List;
import java.util.UUID;

/**
 * A row of {@code products} (data-model.md §2.3) with the brand name joined from
 * {@code brand_profiles}: it is never stored on the card (INV-03).
 */
record ProductCard(
        UUID id,
        UUID brandId,
        String name,
        String brandName,
        int priceUah,
        UUID photoImageId,
        String photoUrl,
        String productUrl,
        ProductStatus status,
        Instant publishedAt,
        /** ADR-0036: the first publication, never reset; null for a card never published. */
        Instant firstPublishedAt,
        Instant createdAt,
        Instant updatedAt,
        /** Where the brand-site import read the card (ADR-0017); null for a hand-made card. */
        String sourceUrl,
        /** Fields of an imported card the brand edited by hand (DB names); empty otherwise. */
        List<String> editedFields,
        /**
         * Since when a complete import no longer lists the card («Немає на сайті», ADR-0017); null
         * while the site lists it. Such a card is always a Draft and can't be published.
         */
        Instant missingSince,
        /** ADR-0019: the clothing category (a key of the fixed list). */
        ProductCategory category,
        /** Who the card is for: WOMEN, MEN or UNISEX. */
        ProductGender gender,
        /**
         * {@code products.import_kind}: {@code site} (ADR-0017), {@code csv} (a file of the brand,
         * addendum (3)) or null for a hand-made card. For a {@code csv} card {@code missingSince}
         * means «Немає у файлі».
         */
        String importKind,
        Integer oldPriceUah,
        Instant saleEndsAt) {

    boolean notOnSite() {
        return missingSince != null;
    }
}
