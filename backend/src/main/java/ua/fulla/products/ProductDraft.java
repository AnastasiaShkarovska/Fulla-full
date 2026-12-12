package ua.fulla.products;

import java.util.UUID;

/**
 * The fields a brand writes into a card, already checked by Bean Validation. The URLs are kept
 * exactly as entered (no UTM, US-26); exactly one photo source is set.
 */
record ProductDraft(String name, int priceUah, UUID photoImageId, String photoUrl, String productUrl,
        /** ADR-0019: the category the brand chose; null when the request left it out. */
        ProductCategory category,
        /** «Для кого» as the brand chose it; null when the request left it out. */
        ProductGender gender,
        /** «Стара ціна»: the price before the brand's sale (> priceUah); null = no sale. */
        Integer oldPriceUah,
        /** The end of the sale (the day after «Акція до», Kyiv); null = no end. Only with oldPriceUah. */
        java.time.Instant saleEndsAt) {

    /** The name is saved the way it was validated: trimmed (CardNameValidator). */
    ProductDraft {
        name = CardNameValidator.normalize(name);
    }

    /** A card without a sale. */
    ProductDraft(String name, int priceUah, UUID photoImageId, String photoUrl, String productUrl,
            ProductCategory category, ProductGender gender) {
        this(name, priceUah, photoImageId, photoUrl, productUrl, category, gender, null, null);
    }
}
