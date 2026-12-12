package ua.fulla.feed;

import java.util.List;
import java.util.UUID;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Repository;

/**
 * Anonymous likes per product and hour ({@code product_likes}, ADR-0031 п. 6). The hour is that
 * of the database clock. No personal data is stored.
 */
@Repository
class ProductLikeRepository {

    record Popular(UUID productId, int likes) {}

    private final JdbcClient jdbc;

    ProductLikeRepository(JdbcClient jdbc) {
        this.jdbc = jdbc;
    }

    /**
     * One like of a Published product for this hour: one atomic upsert. False when the product
     * is unknown or not Published (nothing stored).
     */
    boolean record(UUID productId) {
        return jdbc.sql("""
                INSERT INTO product_likes (product_id, hour, likes)
                SELECT p.id, date_trunc('hour', now()), 1
                FROM products p
                WHERE p.id = :id AND p.status = 'published'
                ON CONFLICT (product_id, hour) DO UPDATE SET likes = product_likes.likes + 1
                """)
            .param("id", productId)
            .update() > 0;
    }

    /** Published products by their likes of the last {@code hours} hours, most liked first. */
    List<Popular> popular(int hours, int limit) {
        return jdbc.sql("""
                SELECT l.product_id, sum(l.likes) AS likes
                FROM product_likes l
                JOIN products p ON p.id = l.product_id AND p.status = 'published'
                WHERE l.hour > now() - make_interval(hours => :hours)
                GROUP BY l.product_id
                HAVING sum(l.likes) > 0
                ORDER BY likes DESC, l.product_id
                LIMIT :limit
                """)
            .param("hours", hours)
            .param("limit", limit)
            .query((rs, rowNum) -> new Popular(rs.getObject("product_id", UUID.class), rs.getInt("likes")))
            .list();
    }
}
