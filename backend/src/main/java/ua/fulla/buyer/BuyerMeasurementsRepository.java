package ua.fulla.buyer;

import java.time.Instant;
import java.util.Optional;
import java.util.UUID;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Repository;

/** SQL of {@code buyer_measurements} («Мої мірки»): one row per buyer, only the buyer's own. */
@Repository
class BuyerMeasurementsRepository {

    record Row(String measurementsJson, Instant updatedAt) {}

    private final JdbcClient jdbc;

    BuyerMeasurementsRepository(JdbcClient jdbc) {
        this.jdbc = jdbc;
    }

    Optional<Row> find(UUID buyerId) {
        return jdbc.sql("SELECT measurements::text AS m, updated_at FROM buyer_measurements WHERE buyer_id = :b")
            .param("b", buyerId)
            .query((rs, n) -> new Row(rs.getString("m"), rs.getTimestamp("updated_at").toInstant()))
            .optional();
    }

    void save(UUID buyerId, String measurementsJson) {
        jdbc.sql("""
                INSERT INTO buyer_measurements (buyer_id, measurements) VALUES (:b, CAST(:m AS jsonb))
                ON CONFLICT (buyer_id) DO UPDATE SET measurements = EXCLUDED.measurements, updated_at = now()
                """)
            .param("b", buyerId)
            .param("m", measurementsJson)
            .update();
    }

    /** «Видалити»: the buyer's own choice; nothing else points at the row. */
    void delete(UUID buyerId) {
        jdbc.sql("DELETE FROM buyer_measurements WHERE buyer_id = :b").param("b", buyerId).update();
    }
}
