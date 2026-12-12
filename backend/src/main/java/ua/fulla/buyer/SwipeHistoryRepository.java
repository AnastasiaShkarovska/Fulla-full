package ua.fulla.buyer;

import java.time.Instant;
import java.util.List;
import java.util.UUID;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Repository;

/** SQL for {@code buyer_swipes} (ADR-0031 п. 3). Every query is for one buyer from the session. */
@Repository
class SwipeHistoryRepository {

    record Swipe(UUID productId, Instant swipedAt) {}

    private final JdbcClient jdbc;

    SwipeHistoryRepository(JdbcClient jdbc) {
        this.jdbc = jdbc;
    }

    /** The buyer's swipes since {@code since}, newest first. */
    List<Swipe> since(UUID buyerId, Instant since) {
        return jdbc.sql("""
                SELECT product_id, swiped_at FROM buyer_swipes
                WHERE buyer_id = :buyer AND swiped_at > :since
                ORDER BY swiped_at DESC, product_id
                """)
            .param("buyer", buyerId)
            .param("since", java.sql.Timestamp.from(since))
            .query((rs, rowNum) -> new Swipe(rs.getObject("product_id", UUID.class),
                rs.getTimestamp("swiped_at").toInstant()))
            .list();
    }

    /**
     * Adds the swipes in one statement: unknown products are ignored, an existing row keeps the
     * later time (idempotent, so a retry or a second device changes nothing).
     */
    void upsert(UUID buyerId, List<Swipe> swipes) {
        if (swipes.isEmpty()) {
            return;
        }
        jdbc.sql("""
                INSERT INTO buyer_swipes (buyer_id, product_id, swiped_at)
                SELECT :buyer, x.id, x.at
                FROM unnest(CAST(:ids AS uuid[]), CAST(:ats AS timestamptz[])) AS x(id, at)
                WHERE EXISTS (SELECT 1 FROM products p WHERE p.id = x.id)
                ON CONFLICT (buyer_id, product_id)
                    DO UPDATE SET swiped_at = greatest(buyer_swipes.swiped_at, EXCLUDED.swiped_at)
                """)
            .param("buyer", buyerId)
            .param("ids", swipes.stream().map(Swipe::productId).toArray(UUID[]::new))
            .param("ats", swipes.stream().map(s -> s.swipedAt().toString()).toArray(String[]::new))
            .update();
    }

    /** Data minimisation: the buyer's swipes older than {@code before} are not kept. */
    void forgetOlderThan(UUID buyerId, Instant before) {
        jdbc.sql("DELETE FROM buyer_swipes WHERE buyer_id = :buyer AND swiped_at <= :before")
            .param("buyer", buyerId)
            .param("before", java.sql.Timestamp.from(before))
            .update();
    }

    /** «Повернути попередню»: one swipe of this buyer; 0 rows when it was not there. */
    void delete(UUID buyerId, UUID productId) {
        jdbc.sql("DELETE FROM buyer_swipes WHERE buyer_id = :buyer AND product_id = :product")
            .param("buyer", buyerId)
            .param("product", productId)
            .update();
    }
}
