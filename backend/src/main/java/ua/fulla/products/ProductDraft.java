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
        ProductGender gender) {

    /** The name is saved the way it was validated: trimmed (CardNameValidator). */
    ProductDraft {
        name = CardNameValidator.normalize(name);
    }
}
