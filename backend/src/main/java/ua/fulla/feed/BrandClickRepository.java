package ua.fulla.feed;

import java.util.HashMap;
import java.util.Map;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Repository;

/**
 * Daily click counters per brand key ({@code brand_clicks}, data-model.md §2.10). The day is
 * the UTC date of the database clock. No personal data is stored.
 */
@Repository
class BrandClickRepository {

    /** The popularity window of {@code clicks30d}: today and the 29 days before it. */
    static final int WINDOW_DAYS = 30;

    private final JdbcClient jdbc;

    BrandClickRepository(JdbcClient jdbc) {
        this.jdbc = jdbc;
    }

    /** One click for today: one atomic upsert, no read before it. */
    void record(String brandKey) {
        jdbc.sql("""
                INSERT INTO brand_clicks (brand_key, day, clicks)
                VALUES (:key, (now() AT TIME ZONE 'UTC')::date, 1)
                ON CONFLICT (brand_key, day) DO UPDATE SET clicks = brand_clicks.clicks + 1
                """)
            .param("key", brandKey)
            .update();
    }

    /** Clicks of the last {@link #WINDOW_DAYS} days per brand key; brands without clicks are absent. */
    Map<String, Integer> clicksInWindow() {
        Map<String, Integer> clicks = new HashMap<>();
        for (Map.Entry<String, Integer> row : jdbc.sql("""
                SELECT brand_key, sum(clicks) AS clicks
                FROM brand_clicks
                WHERE day > (now() AT TIME ZONE 'UTC')::date - :days
                GROUP BY brand_key
                """)
            .param("days", WINDOW_DAYS)
            .query((rs, rowNum) -> Map.entry(rs.getString("brand_key"), rs.getInt("clicks")))
            .list()) {
            clicks.put(row.getKey(), row.getValue());
        }
        return clicks;
    }
}
