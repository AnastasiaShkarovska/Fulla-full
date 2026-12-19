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
        @JsonInclude(JsonInclude.Include.NON_NULL) Instant publishedAt,
        /**
         * ADR-0036: the card's first publication, never reset (a republish or a re-import moves
         * publishedAt only). «Новинки» sort by it; left out for a card never published.
         */
        @JsonInclude(JsonInclude.Include.NON_NULL) Instant firstPublishedAt,
        /**
         * Colour switching (2026-12-10): the model the card is one colour of — the same opaque
         * text on every colour of it; left out for a card that is no colour of a model. The
         * catalogue and the swipe feed show one card per model.
         */
        @JsonInclude(JsonInclude.Include.NON_NULL) String modelKey,
        /** The model's colours (this card's included), the clickable ones first; with modelKey only. */
        @JsonInclude(JsonInclude.Include.NON_EMPTY) List<ModelColor> modelColors,
        /** «Знижки й акції»: the price before the brand's sale, while it is on (products.Sale). */
        @JsonInclude(JsonInclude.Include.NON_NULL) Integer oldPriceUah,
        /** The sale's discount rounded to a whole percent; with oldPriceUah only. */
        @JsonInclude(JsonInclude.Include.NON_NULL) Integer discountPercent,
        /** When the sale ends; left out without an end (or without a sale). */
        @JsonInclude(JsonInclude.Include.NON_NULL) Instant saleEndsAt,
        /** Product reviews: how many are published; left out without reviews. */
        @JsonInclude(JsonInclude.Include.NON_NULL) Integer reviewsCount,
        /** Their average rating, one decimal (4.6); with reviewsCount only. */
        @JsonInclude(JsonInclude.Include.NON_NULL) Double ratingAverage) {

    /** A card that is no colour of a model. */
    FeedCard(UUID id, String name, String brandName, String collectionName, int priceUah, String photoUrl,
            String productUrl, String category, ProductGender gender, List<String> brandStoreCities, List<Size> sizes,
            List<Color> colors, String material, String description, Instant publishedAt, Instant firstPublishedAt) {
        this(id, name, brandName, collectionName, priceUah, photoUrl, productUrl, category, gender, brandStoreCities,
            sizes, colors, material, description, publishedAt, firstPublishedAt, null, null, null, null, null, null,
            null);
    }

    /** This card as a colour of a model (or, with nulls, of none). */
    FeedCard withModel(String key, List<ModelColor> colors) {
        return new FeedCard(id, name, brandName, collectionName, priceUah, photoUrl, productUrl, category, gender,
            brandStoreCities, sizes, this.colors, material, description, publishedAt, firstPublishedAt, key, colors, oldPriceUah,
            discountPercent, saleEndsAt, reviewsCount, ratingAverage);
    }

    /** This card with the brand's sale (null old price = no sale; the end only with a sale). */
    FeedCard withSale(Integer old, Instant endsAt) {
        boolean on = old != null && old > priceUah;
        return new FeedCard(id, name, brandName, collectionName, priceUah, photoUrl, productUrl, category, gender,
            brandStoreCities, sizes, colors, material, description, publishedAt, firstPublishedAt, modelKey, modelColors,
            on ? old : null, on ? ua.fulla.products.Sale.percent(old, priceUah) : null, on ? endsAt : null,
            reviewsCount, ratingAverage);
    }

    /** This card with its reviews (count 0 = none: both left out of the JSON). */
    FeedCard withReviews(int count, Double average) {
        boolean any = count > 0;
        return new FeedCard(id, name, brandName, collectionName, priceUah, photoUrl, productUrl, category, gender,
            brandStoreCities, sizes, colors, material, description, publishedAt, firstPublishedAt, modelKey, modelColors, oldPriceUah,
            discountPercent, saleEndsAt, any ? count : null, any ? average : null);
    }

    /**
     * One colour of the model: {@code colorKey} (the colour name in lower case), {@code label},
     * {@code hex} (null for an unknown name), and the card of that colour — {@code productId},
     * {@code photoUrl}, {@code available} (published with a size in stock, or without sizes). A
     * colour without a card of its own has {@code productId} and {@code photoUrl} null (shown,
     * not clickable). A colour the source has but can't be ordered now (its card is a Draft, so
     * not in the feed) comes with {@code available: false} and its own {@code name},
     * {@code priceUah}, {@code productUrl} and {@code sizes}, to be shown as «Немає в наявності».
     */
    record ModelColor(
            String colorKey,
            String label,
            String hex,
            UUID productId,
            String photoUrl,
            boolean available,
            @JsonInclude(JsonInclude.Include.NON_NULL) String name,
            @JsonInclude(JsonInclude.Include.NON_NULL) Integer priceUah,
            @JsonInclude(JsonInclude.Include.NON_NULL) String productUrl,
            @JsonInclude(JsonInclude.Include.NON_NULL) List<Size> sizes) {}

    /**
     * {@code {"label":"M","available":true}}, in site order; {@code "quantity":2} only when the
     * source stated the exact number of items left (left out when unknown, never {@code null}).
     */
    record Size(String label, boolean available, @JsonInclude(JsonInclude.Include.NON_NULL) Integer quantity) {}

    /** {@code {"name":"бежевий","hex":"#D9C4A5"}}; {@code hex} is null for an unknown colour name. */
    record Color(String name, String hex) {}

    /** ADR-0036 «Новинка»: first published within the last 14 days (products.NewArrivals). */
    @com.fasterxml.jackson.annotation.JsonProperty("isNew")
    public boolean isNew() {
        return ua.fulla.common.NewArrivals.isNew(firstPublishedAt, Instant.now());
    }

    /** Until when the card is new; left out for a card never published. */
    @com.fasterxml.jackson.annotation.JsonProperty("newUntil")
    @JsonInclude(JsonInclude.Include.NON_NULL)
    public Instant newUntil() {
        return ua.fulla.common.NewArrivals.newUntil(firstPublishedAt);
    }
}
