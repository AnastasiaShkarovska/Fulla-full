package ua.fulla.feed;

import com.fasterxml.jackson.annotation.JsonInclude;
import java.time.Instant;
import java.util.List;
import java.util.UUID;
import ua.fulla.products.ProductGender;

/**
 * A card of {@code GET /api/feed}: {@code PublicCard} (api.md §2.2) plus the optional details of
 * imported cards (ADR-0014). The details are left out of the JSON when the card has none, which
 * is always the case for brand-made cards.
 */
record FeedCard(
        UUID id,
        String name,
        String brandName,
        /**
         * ADR-0020: the collection of a marketplace brand (Всі. Свої → «SIL'», …); left out of
         * the JSON for every other card, never sent as {@code null}.
         */
        @JsonInclude(JsonInclude.Include.NON_NULL) String collectionName,
        int priceUah,
        String photoUrl,
        String productUrl,
        /** ADR-0019: the category key («dresses», …, «other»); every card has one. */
        String category,
        /** Who the card is for: WOMEN, MEN or UNISEX (a unisex card is in neither section). */
        ProductGender gender,
        /**
         * Store cities of the card's brand (data-model.md §2.7), city-directory keys in directory
         * order; always present, [] for an online-only brand and for imported demo cards.
         */
        List<String> brandStoreCities,
        @JsonInclude(JsonInclude.Include.NON_EMPTY) List<Size> sizes,
        @JsonInclude(JsonInclude.Include.NON_EMPTY) List<Color> colors,
        @JsonInclude(JsonInclude.Include.NON_NULL) String material,
        @JsonInclude(JsonInclude.Include.NON_NULL) String description,
        /**
         * 2026-12-01: when the card was (last) published, ISO-8601 UTC — the catalogue's
         * «Спочатку нові» sorts by it on the client. Left out for a card that isn't published
         * (GET /api/products?ids= also lists unpublished ones).
         */
        @JsonInclude(JsonInclude.Include.NON_NULL) Instant publishedAt) {

    /**
     * {@code {"label":"M","available":true}}, in site order; {@code "quantity":2} only when the
     * source stated the exact number of items left (left out when unknown, never {@code null}).
     */
    record Size(String label, boolean available, @JsonInclude(JsonInclude.Include.NON_NULL) Integer quantity) {}

    /** {@code {"name":"бежевий","hex":"#D9C4A5"}}; {@code hex} is null for an unknown colour name. */
    record Color(String name, String hex) {}
}
