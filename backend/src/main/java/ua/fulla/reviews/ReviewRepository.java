package ua.fulla.reviews;

import java.sql.ResultSet;
import java.sql.SQLException;
import java.util.EnumMap;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.UUID;
import java.util.stream.Collectors;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Repository;
import ua.fulla.common.Timestamps;
import ua.fulla.reviews.ReviewViews.BrandItem;
import ua.fulla.reviews.ReviewViews.BrandStats;
import ua.fulla.reviews.ReviewViews.Item;
import ua.fulla.reviews.ReviewViews.PurchasedItem;
import ua.fulla.reviews.ReviewViews.Summary;

/**
 * {@code product_reviews}. Every brand query joins {@code products} and filters by the session's
 * brand (INV-07): a review of another brand's product is «not found». Lists of IDs go as one
 * comma-joined text (a Java array parameter would be expanded into a list of «?»).
 */
@Repository
class ReviewRepository {

    /** The buyer side's order of a product's reviews. */
    enum Sort {
        NEW("r.created_at DESC, r.id DESC"),
        BEST("r.rating DESC, r.created_at DESC, r.id DESC"),
        WORST("r.rating ASC, r.created_at DESC, r.id DESC");

        private final String orderBy;

        Sort(String orderBy) {
            this.orderBy = orderBy;
        }
    }

    /** The cabinet's filter chips: «Усі», «Нові», «Без відповіді», «1–3 ★». */
    enum BrandFilter {
        ALL("TRUE"),
        NEW("r.seen_by_brand_at IS NULL"),
        UNANSWERED("r.brand_reply IS NULL"),
        LOW("r.rating <= 3");

        private final String where;

        BrandFilter(String where) {
            this.where = where;
        }
    }

    /** A received order line of the buyer: the review is tied to it, with its size. */
    record Purchase(UUID orderItemId, String sizeLabel) {}

    /** One row of the fit counts per product, for the cabinet's «Підказки». */
    record FitCount(UUID productId, String name, ReviewFit fit, int count, int total) {}

    private final JdbcClient jdbc;

    ReviewRepository(JdbcClient jdbc) {
        this.jdbc = jdbc;
    }

    /* ---------- The product and the buyer ---------- */

    boolean isPublished(UUID productId) {
        return jdbc.sql("SELECT EXISTS (SELECT 1 FROM products WHERE id = :id AND status = 'published')")
            .param("id", productId).query(Boolean.class).single();
    }

    /**
     * «Покупка підтверджена»: the buyer's order line of this product whose brand order is
     * delivered (received). The line the buyer's review already has comes first, then the first
     * delivered one; a line tied to another review never.
     */
    Optional<Purchase> receivedPurchase(UUID productId, UUID buyerId) {
        return jdbc.sql("""
                SELECT oi.id, oi.size_label
                FROM order_items oi
                JOIN brand_orders bo ON bo.id = oi.brand_order_id
                JOIN orders o ON o.id = bo.order_id
                LEFT JOIN product_reviews r ON r.order_item_id = oi.id
                WHERE o.buyer_id = :buyer AND oi.product_id = :product AND bo.status = 'delivered'
                  AND (r.id IS NULL OR (r.buyer_id = :buyer AND r.product_id = :product))
                ORDER BY (r.id IS NOT NULL) DESC, bo.delivered_at NULLS LAST, oi.id
                LIMIT 1
                """)
            .param("buyer", buyerId).param("product", productId)
            .query((rs, n) -> new Purchase(rs.getObject("id", UUID.class), rs.getString("size_label")))
            .optional();
    }

    /** The buyer has a review of the product that is not deleted (published or hidden). */
    boolean hasReview(UUID productId, UUID buyerId) {
        return jdbc.sql("""
                SELECT EXISTS (SELECT 1 FROM product_reviews
                               WHERE product_id = :product AND buyer_id = :buyer AND status <> 'deleted')
                """)
            .param("buyer", buyerId).param("product", productId).query(Boolean.class).single();
    }

    /**
     * The buyer's received order lines, the latest delivery first, with the rating of the
     * buyer's review of the product (null: none yet). Lines of products no longer published are
     * left out unless reviewed (they can't get a review).
     */
    List<PurchasedItem> receivedItems(UUID buyerId) {
        return jdbc.sql("""
                SELECT oi.id, o.number, oi.product_id, oi.product_name, oi.size_label, bo.delivered_at,
                       COALESCE(oi.photo_url,
                                CASE WHEN p.photo_image_id IS NOT NULL THEN '/api/images/' || p.photo_image_id END,
                                p.photo_url) AS photo,
                       r.rating
                FROM order_items oi
                JOIN brand_orders bo ON bo.id = oi.brand_order_id
                JOIN orders o ON o.id = bo.order_id
                JOIN products p ON p.id = oi.product_id
                LEFT JOIN product_reviews r
                       ON r.product_id = oi.product_id AND r.buyer_id = o.buyer_id AND r.status <> 'deleted'
                WHERE o.buyer_id = :buyer AND bo.status = 'delivered'
                  AND (p.status = 'published' OR r.id IS NOT NULL)
                ORDER BY bo.delivered_at DESC NULLS LAST, o.number DESC, oi.id
                """)
            .param("buyer", buyerId)
            .query((rs, n) -> new PurchasedItem(rs.getObject("id", UUID.class), rs.getString("number"),
                rs.getObject("product_id", UUID.class), rs.getString("product_name"), rs.getString("photo"),
                rs.getString("size_label"), Timestamps.instant(rs, "delivered_at"),
                (Integer) rs.getObject("rating", Integer.class)))
            .list();
    }

    /** The buyer's reviews written or changed in the last hour, the one of this product left out. */
    int writesInLastHour(UUID buyerId, UUID exceptProductId) {
        return jdbc.sql("""
                SELECT count(*) FROM product_reviews
                WHERE buyer_id = :buyer AND product_id <> :product AND updated_at > now() - interval '1 hour'
                """)
            .param("buyer", buyerId).param("product", exceptProductId).query(Integer.class).single();
    }

    /* ---------- The buyer side ---------- */

    /**
     * Creates the buyer's review or replaces its content. With a purchase the review is tied to
     * that order line and takes its size («Покупка підтверджена»); without one (an older review
     * being edited) its line and size stay. The brand sees it as new again (seen_by_brand_at =
     * NULL); its reply stays. A deleted one comes back published, a hidden one stays hidden.
     */
    void upsert(UUID productId, UUID buyerId, int rating, String text, ReviewFit fit, Purchase purchase) {
        jdbc.sql("""
                INSERT INTO product_reviews (product_id, buyer_id, rating, text, size_label, fit, verified_purchase,
                                             order_item_id)
                VALUES (:product, :buyer, :rating, :text, :size, :fit, CAST(:item AS uuid) IS NOT NULL,
                        CAST(:item AS uuid))
                ON CONFLICT (product_id, buyer_id) DO UPDATE SET
                    rating = EXCLUDED.rating, text = EXCLUDED.text, fit = EXCLUDED.fit,
                    size_label = CASE WHEN EXCLUDED.order_item_id IS NOT NULL THEN EXCLUDED.size_label
                                      ELSE product_reviews.size_label END,
                    order_item_id = COALESCE(EXCLUDED.order_item_id, product_reviews.order_item_id),
                    verified_purchase = COALESCE(EXCLUDED.order_item_id, product_reviews.order_item_id) IS NOT NULL,
                    status = CASE WHEN product_reviews.status = 'deleted' THEN 'published'
                                  ELSE product_reviews.status END,
                    created_at = CASE WHEN product_reviews.status = 'deleted' THEN now()
                                      ELSE product_reviews.created_at END,
                    seen_by_brand_at = NULL, updated_at = now()
                """)
            .param("product", productId).param("buyer", buyerId).param("rating", rating).param("text", text)
            .param("size", purchase == null ? null : purchase.sizeLabel())
            .param("fit", fit == null ? null : fit.key())
            .param("item", purchase == null ? null : purchase.orderItemId().toString())
            .update();
    }

    /** «Видалити»: never listed again (no DELETE on business tables, CLAUDE.md §5.4). */
    boolean markDeleted(UUID productId, UUID buyerId) {
        return jdbc.sql("""
                UPDATE product_reviews SET status = 'deleted', updated_at = now()
                WHERE product_id = :product AND buyer_id = :buyer AND status <> 'deleted'
                """)
            .param("product", productId).param("buyer", buyerId).update() > 0;
    }

    private static final String ITEM_COLUMNS = """
        r.id, r.buyer_id, r.rating, r.text, r.size_label, r.fit, r.verified_purchase, r.created_at, r.updated_at,
        r.brand_reply, r.brand_replied_at, b.display_name
        """;

    /** The buyer's own review (published or hidden), or empty. */
    Optional<Item> mine(UUID productId, UUID buyerId) {
        return jdbc.sql("SELECT " + ITEM_COLUMNS + """
                FROM product_reviews r JOIN buyer_accounts b ON b.id = r.buyer_id
                WHERE r.product_id = :product AND r.buyer_id = :buyer AND r.status <> 'deleted'
                """)
            .param("product", productId).param("buyer", buyerId)
            .query((rs, n) -> item(rs, buyerId)).optional();
    }

    /** A page of the product's published reviews; {@code limit} rows from {@code offset}. */
    List<Item> published(UUID productId, Sort sort, int offset, int limit, UUID viewer) {
        return jdbc.sql("SELECT " + ITEM_COLUMNS + """
                FROM product_reviews r JOIN buyer_accounts b ON b.id = r.buyer_id
                WHERE r.product_id = :product AND r.status = 'published'
                ORDER BY %s
                LIMIT :limit OFFSET :offset
                """.formatted(sort.orderBy))
            .param("product", productId).param("limit", limit).param("offset", offset)
            .query((rs, n) -> item(rs, viewer)).list();
    }

    Summary summary(UUID productId) {
        return jdbc.sql("""
                SELECT count(*) AS n, round(avg(rating), 1) AS average,
                       count(*) FILTER (WHERE fit = 'true_to_size') AS true_to_size,
                       count(*) FILTER (WHERE fit = 'runs_small') AS runs_small,
                       count(*) FILTER (WHERE fit = 'runs_large') AS runs_large
                FROM product_reviews WHERE product_id = :product AND status = 'published'
                """)
            .param("product", productId)
            .query((rs, n) -> {
                Map<ReviewFit, Integer> fit = new EnumMap<>(ReviewFit.class);
                for (ReviewFit f : ReviewFit.values()) {
                    fit.put(f, rs.getInt(f.key()));
                }
                java.math.BigDecimal average = rs.getBigDecimal("average");
                return new Summary(rs.getInt("n"), average == null ? null : average.doubleValue(), fit);
            })
            .single();
    }

    /* ---------- The brand side ---------- */

    private static final String BRAND_FROM = """
        FROM product_reviews r
        JOIN products p ON p.id = r.product_id
        JOIN buyer_accounts b ON b.id = r.buyer_id
        WHERE p.brand_id = :brand AND r.status = 'published'
          AND (CAST(:product AS uuid) IS NULL OR r.product_id = CAST(:product AS uuid))
        """;

    List<BrandItem> brandPage(UUID brandId, BrandFilter filter, UUID productId, int offset, int limit) {
        return jdbc.sql("SELECT " + ITEM_COLUMNS + """
                , r.product_id, r.seen_by_brand_at, p.name AS product_name, p.photo_image_id, p.photo_url
                """ + BRAND_FROM + " AND " + filter.where + """

                ORDER BY r.created_at DESC, r.id DESC
                LIMIT :limit OFFSET :offset
                """)
            .param("brand", brandId).param("product", productId == null ? null : productId.toString())
            .param("limit", limit).param("offset", offset)
            .query((rs, n) -> {
                Item item = item(rs, null);
                UUID image = rs.getObject("photo_image_id", UUID.class);
                return new BrandItem(item.id(), rs.getObject("product_id", UUID.class), rs.getString("product_name"),
                    image != null ? "/api/images/" + image : rs.getString("photo_url"), item.author(), item.rating(),
                    item.text(), item.sizeLabel(), item.fit(), item.verifiedPurchase(), item.createdAt(),
                    item.updatedAt(), rs.getObject("seen_by_brand_at") == null, item.brandReply(),
                    item.brandRepliedAt());
            })
            .list();
    }

    BrandStats brandStats(UUID brandId, UUID productId) {
        return jdbc.sql("""
                SELECT count(*) AS n, round(avg(r.rating), 1) AS average,
                       count(*) FILTER (WHERE r.seen_by_brand_at IS NULL) AS fresh,
                       count(*) FILTER (WHERE r.brand_reply IS NULL) AS unanswered
                """ + BRAND_FROM)
            .param("brand", brandId).param("product", productId == null ? null : productId.toString())
            .query((rs, n) -> {
                java.math.BigDecimal average = rs.getBigDecimal("average");
                return new BrandStats(average == null ? null : average.doubleValue(), rs.getInt("n"),
                    rs.getInt("fresh"), rs.getInt("unanswered"));
            })
            .single();
    }

    int newCount(UUID brandId) {
        return brandStats(brandId, null).fresh();
    }

    /** The brand's reply (null removes it); false when the review is not the brand's or not published. */
    boolean reply(UUID brandId, UUID reviewId, String text) {
        return jdbc.sql("""
                UPDATE product_reviews r SET brand_reply = :text,
                       brand_replied_at = CASE WHEN CAST(:text AS varchar) IS NULL THEN NULL ELSE now() END,
                       seen_by_brand_at = COALESCE(r.seen_by_brand_at, now())
                FROM products p
                WHERE r.id = :id AND p.id = r.product_id AND p.brand_id = :brand AND r.status = 'published'
                """)
            .param("text", text).param("id", reviewId).param("brand", brandId).update() > 0;
    }

    /** «Поскаржитися»: hidden from everyone; false when the review is not the brand's or not published. */
    boolean hide(UUID brandId, UUID reviewId) {
        return jdbc.sql("""
                UPDATE product_reviews r SET status = 'hidden', seen_by_brand_at = COALESCE(r.seen_by_brand_at, now())
                FROM products p
                WHERE r.id = :id AND p.id = r.product_id AND p.brand_id = :brand AND r.status = 'published'
                """)
            .param("id", reviewId).param("brand", brandId).update() > 0;
    }

    /** The reviews the cabinet has shown: no longer «нове». Another brand's IDs change nothing. */
    int markSeen(UUID brandId, List<UUID> ids) {
        if (ids.isEmpty()) {
            return 0;
        }
        return jdbc.sql("""
                UPDATE product_reviews r SET seen_by_brand_at = now()
                FROM products p
                WHERE r.id = ANY(CAST(string_to_array(:ids, ',') AS uuid[])) AND p.id = r.product_id
                  AND p.brand_id = :brand AND r.seen_by_brand_at IS NULL
                """)
            .param("ids", ids.stream().map(UUID::toString).collect(Collectors.joining(",")))
            .param("brand", brandId).update();
    }

    /** For each of the brand's products: how many published reviews state each fit, and the total. */
    List<FitCount> fitCounts(UUID brandId) {
        return jdbc.sql("""
                SELECT p.id, p.name, r.fit, count(*) AS n,
                       (SELECT count(*) FROM product_reviews t WHERE t.product_id = p.id AND t.status = 'published')
                           AS total
                FROM product_reviews r JOIN products p ON p.id = r.product_id
                WHERE p.brand_id = :brand AND r.status = 'published' AND r.fit IS NOT NULL
                GROUP BY p.id, p.name, r.fit
                """)
            .param("brand", brandId)
            .query((rs, n) -> new FitCount(rs.getObject("id", UUID.class), rs.getString("name"),
                ReviewFit.fromKey(rs.getString("fit")).orElse(null), rs.getInt("n"), rs.getInt("total")))
            .list().stream()
            .filter(row -> row.fit() != null)
            .toList();
    }

    /* ---------- Mapping ---------- */

    private static Item item(ResultSet rs, UUID viewer) throws SQLException {
        UUID buyer = rs.getObject("buyer_id", UUID.class);
        return new Item(
            rs.getObject("id", UUID.class),
            firstName(rs.getString("display_name")),
            rs.getInt("rating"),
            rs.getString("text"),
            rs.getString("size_label"),
            ReviewFit.fromKey(rs.getString("fit")).orElse(null),
            rs.getBoolean("verified_purchase"),
            Timestamps.instant(rs, "created_at"),
            Timestamps.instant(rs, "updated_at"),
            rs.getString("brand_reply"),
            Timestamps.instant(rs, "brand_replied_at"),
            viewer != null && viewer.equals(buyer));
    }

    /** «Олена Коваль» → «Олена»: only the first name is shown; null when there is none. */
    static String firstName(String displayName) {
        if (displayName == null || displayName.isBlank()) {
            return null;
        }
        return displayName.strip().split("\\s+")[0];
    }
}
