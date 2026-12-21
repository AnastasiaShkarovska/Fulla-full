package ua.fulla.reviews;

import java.util.ArrayList;
import java.util.Comparator;
import java.util.HashSet;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Optional;
import java.util.Set;
import java.util.UUID;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import ua.fulla.common.ApiException;
import ua.fulla.common.ErrorCode;
import ua.fulla.reviews.ReviewRepository.BrandFilter;
import ua.fulla.reviews.ReviewRepository.Purchase;
import ua.fulla.reviews.ReviewRepository.Sort;
import ua.fulla.reviews.ReviewViews.BrandPage;
import ua.fulla.reviews.ReviewViews.Insight;
import ua.fulla.reviews.ReviewViews.Item;
import ua.fulla.reviews.ReviewViews.Page;
import ua.fulla.reviews.ReviewViews.PurchasedItem;
import ua.fulla.reviews.ReviewViews.Reviewable;

/**
 * Product reviews: a buyer who bought and received the product writes one per product (and
 * changes or deletes it), everyone reads the published ones, the product's brand answers, reports
 * and gets hints from them.
 */
@Service
class ReviewService {

    static final int MAX_TEXT = 1000;
    static final int PAGE_SIZE = 10;
    static final int BRAND_PAGE_SIZE = 20;
    /** Rate limit: reviews a buyer may write or change per hour. */
    static final int MAX_WRITES_PER_HOUR = 10;
    /** «Підказки»: a fit said by at least this share of the product's reviews… */
    static final double INSIGHT_SHARE = 0.3;
    /** …with at least this many reviews. */
    static final int INSIGHT_MIN_REVIEWS = 3;

    /** PUT /api/products/{id}/reviews/mine. The size is the purchased one (never sent). */
    record WriteRequest(Integer rating, String text, String fit) {}

    private final ReviewRepository repository;
    private final ReviewTextFilter filter;

    ReviewService(ReviewRepository repository, ReviewTextFilter filter) {
        this.repository = repository;
        this.filter = filter;
    }

    /* ---------- Everyone ---------- */

    Page page(UUID productId, String sort, String cursor, UUID viewer) {
        Sort order = parse(Sort.class, sort, Sort.NEW, "sort");
        int offset = offset(cursor);
        List<Item> rows = repository.published(productId, order, offset, PAGE_SIZE + 1, viewer);
        boolean more = rows.size() > PAGE_SIZE;
        return new Page(repository.summary(productId), more ? rows.subList(0, PAGE_SIZE) : rows,
            more ? String.valueOf(offset + PAGE_SIZE) : null);
    }

    /* ---------- The buyer ---------- */

    Optional<Item> mine(UUID productId, UUID buyerId) {
        return repository.mine(productId, buyerId);
    }

    /** «Що я можу оцінити» and the reviewed lines (GET /api/me/reviewable). */
    Reviewable reviewable(UUID buyerId) {
        List<PurchasedItem> toReview = new ArrayList<>();
        List<PurchasedItem> reviewed = new ArrayList<>();
        Set<UUID> products = new HashSet<>();
        for (PurchasedItem item : repository.receivedItems(buyerId)) {
            if (item.rating() != null) {
                reviewed.add(item);
            } else if (products.add(item.productId())) {
                // One review per product: a repeat order of it is not asked again.
                toReview.add(item);
            }
        }
        return new Reviewable(toReview, reviewed);
    }

    /**
     * Creates or replaces the buyer's review of a published product (checks in form order). A new
     * review needs a received purchase (403 REVIEW_NOT_PURCHASED); an older review without one may
     * still be changed (it stays unmarked).
     */
    Item write(UUID productId, UUID buyerId, WriteRequest request) {
        if (!repository.isPublished(productId)) {
            throw new ApiException(HttpStatus.NOT_FOUND, ErrorCode.NOT_FOUND, "No such product");
        }
        Purchase purchase = repository.receivedPurchase(productId, buyerId).orElse(null);
        if (purchase == null && !repository.hasReview(productId, buyerId)) {
            throw new ApiException(HttpStatus.FORBIDDEN, ErrorCode.REVIEW_NOT_PURCHASED,
                "Only a buyer who received this product may review it");
        }
        Integer rating = request.rating();
        if (rating == null || rating < 1 || rating > 5) {
            throw invalid("rating", "rating: 1-5");
        }
        ReviewFit fit = null;
        if (request.fit() != null && !request.fit().isBlank()) {
            fit = ReviewFit.fromKey(request.fit().strip().toUpperCase(Locale.ROOT))
                .orElseThrow(() -> invalid("fit", "fit: TRUE_TO_SIZE, RUNS_SMALL or RUNS_LARGE"));
        }
        String text = request.text() == null ? "" : request.text().strip();
        if (text.isEmpty() || text.length() > MAX_TEXT) {
            throw invalid("text", "text: 1-1000 characters");
        }
        if (filter.rejects(text)) {
            throw new ApiException(HttpStatus.UNPROCESSABLE_ENTITY, ErrorCode.REVIEW_TEXT_REJECTED,
                "The review text contains a word of the banned list", Map.of("text", ErrorCode.REVIEW_TEXT_REJECTED));
        }
        if (repository.writesInLastHour(buyerId, productId) >= MAX_WRITES_PER_HOUR) {
            throw new ApiException(HttpStatus.TOO_MANY_REQUESTS, ErrorCode.TOO_MANY_REQUESTS,
                "At most " + MAX_WRITES_PER_HOUR + " reviews an hour");
        }
        repository.upsert(productId, buyerId, rating, text, fit, purchase);
        return repository.mine(productId, buyerId).orElseThrow();
    }

    void delete(UUID productId, UUID buyerId) {
        if (!repository.markDeleted(productId, buyerId)) {
            throw new ApiException(HttpStatus.NOT_FOUND, ErrorCode.NOT_FOUND, "No review of this buyer");
        }
    }

    /* ---------- The brand (only reviews of its own products) ---------- */

    BrandPage brandPage(UUID brandId, String filterKey, UUID productId, String cursor) {
        BrandFilter filterValue = parse(BrandFilter.class, filterKey, BrandFilter.ALL, "filter");
        int offset = offset(cursor);
        var rows = repository.brandPage(brandId, filterValue, productId, offset, BRAND_PAGE_SIZE + 1);
        boolean more = rows.size() > BRAND_PAGE_SIZE;
        return new BrandPage(more ? rows.subList(0, BRAND_PAGE_SIZE) : rows,
            repository.brandStats(brandId, productId), more ? String.valueOf(offset + BRAND_PAGE_SIZE) : null);
    }

    int newCount(UUID brandId) {
        return repository.newCount(brandId);
    }

    /** The reply; a blank text removes it. 404 for another brand's or a hidden review. */
    void reply(UUID brandId, UUID reviewId, String rawText) {
        String text = rawText == null || rawText.isBlank() ? null : rawText.strip();
        if (text != null && text.length() > MAX_TEXT) {
            throw invalid("text", "text: at most 1000 characters");
        }
        if (!repository.reply(brandId, reviewId, text)) {
            throw new ApiException(HttpStatus.NOT_FOUND, ErrorCode.NOT_FOUND, "No such review");
        }
    }

    void report(UUID brandId, UUID reviewId) {
        if (!repository.hide(brandId, reviewId)) {
            throw new ApiException(HttpStatus.NOT_FOUND, ErrorCode.NOT_FOUND, "No such review");
        }
    }

    void markSeen(UUID brandId, List<UUID> ids) {
        if (ids != null && ids.size() > 100) {
            throw invalid("ids", "ids: at most 100");
        }
        repository.markSeen(brandId, ids == null ? List.of() : ids);
    }

    /** Products where ≥ 30 % of ≥ 3 reviews say «маломірить» or «великомірить», the strongest first. */
    List<Insight> insights(UUID brandId) {
        return repository.fitCounts(brandId).stream()
            .filter(row -> row.fit() != ReviewFit.TRUE_TO_SIZE && row.total() >= INSIGHT_MIN_REVIEWS)
            .map(row -> new Insight(row.productId(), row.name(), row.fit(),
                Math.round(100.0 * row.count() / row.total()) / 100.0))
            .filter(insight -> insight.share() >= INSIGHT_SHARE)
            .sorted(Comparator.comparingDouble(Insight::share).reversed().thenComparing(Insight::name))
            .toList();
    }

    /* ---------- Helpers ---------- */

    private static <E extends Enum<E>> E parse(Class<E> type, String raw, E fallback, String field) {
        if (raw == null || raw.isBlank()) {
            return fallback;
        }
        try {
            return Enum.valueOf(type, raw.strip().toUpperCase(Locale.ROOT));
        } catch (IllegalArgumentException e) {
            throw invalid(field, field + ": unknown value");
        }
    }

    /** The cursor is the offset of the next page (a non-negative number). */
    private static int offset(String cursor) {
        if (cursor == null || cursor.isBlank()) {
            return 0;
        }
        try {
            int offset = Integer.parseInt(cursor);
            if (offset >= 0) {
                return offset;
            }
        } catch (NumberFormatException e) {
            // falls through
        }
        throw invalid("cursor", "cursor: not a cursor of this list");
    }

    private static ApiException invalid(String field, String message) {
        return new ApiException(HttpStatus.BAD_REQUEST, ErrorCode.VALIDATION_FAILED, message,
            Map.of(field, ErrorCode.VALIDATION_FAILED));
    }
}
