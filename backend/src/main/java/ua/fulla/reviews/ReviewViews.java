package ua.fulla.reviews;

import com.fasterxml.jackson.annotation.JsonProperty;
import java.time.Instant;
import java.util.List;
import java.util.Map;
import java.util.UUID;

/** The JSON of the review endpoints (buyer: /api/products/{id}/reviews…, brand: /api/brand/reviews…). */
final class ReviewViews {

    private ReviewViews() {}

    /**
     * {@code count} published reviews, {@code average} rounded to one decimal (null without
     * reviews), {@code fit}: how many said TRUE_TO_SIZE / RUNS_SMALL / RUNS_LARGE.
     */
    record Summary(int count, Double average, Map<ReviewFit, Integer> fit) {}

    /**
     * One review as buyers see it. {@code author}: the buyer's first name, null when there is none
     * (the page then writes «Покупець»); {@code mine}: written by the buyer of the session.
     */
    record Item(UUID id, String author, int rating, String text, String sizeLabel, ReviewFit fit,
            boolean verifiedPurchase, Instant createdAt, Instant updatedAt, String brandReply,
            Instant brandRepliedAt, boolean mine) {}

    /** GET /api/products/{id}/reviews: {@code nextCursor} null on the last page. */
    record Page(Summary summary, List<Item> items, String nextCursor) {}

    /** One review in the brand's cabinet, with its product; {@code isNew}: not seen by the brand yet. */
    record BrandItem(UUID id, UUID productId, String productName, String productPhotoUrl, String author,
            int rating, String text, String sizeLabel, ReviewFit fit, boolean verifiedPurchase, Instant createdAt,
            Instant updatedAt, boolean isNew, String brandReply, Instant brandRepliedAt) {}

    /** The tiles of /brand/reviews (for one product with {@code productId}). */
    record BrandStats(Double average, int count, @JsonProperty("new") int fresh, int unanswered) {}

    /** GET /api/brand/reviews. */
    record BrandPage(List<BrandItem> items, BrandStats stats, String nextCursor) {}

    /** «Підказки»: {@code share} of the product's reviews say {@code fit} (0…1, two decimals). */
    record Insight(UUID productId, String name, ReviewFit fit, double share) {}

    /** GET /api/brand/reviews/new-count: the badge of «Відгуки» in the cabinet menu. */
    record NewCount(int count) {}
}
