package ua.fulla.buyer;

import java.sql.Array;
import java.sql.ResultSet;
import java.sql.SQLException;
import java.util.List;
import java.util.Optional;
import java.util.UUID;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Repository;
import tools.jackson.databind.json.JsonMapper;
import ua.fulla.common.Timestamps;

/** {@code buyer_style_preferences}: one row per buyer, written whole (data-model: «Твій стиль»). */
@Repository
class StylePreferencesRepository {

    private static final JsonMapper JSON = JsonMapper.builder().build();

    private final JdbcClient jdbc;

    StylePreferencesRepository(JdbcClient jdbc) {
        this.jdbc = jdbc;
    }

    Optional<StylePreferences> find(UUID buyerId) {
        return jdbc.sql("""
                SELECT brands, colors, disliked_colors, styles, top_sizes, bottom_sizes, categories, fits,
                       occasions, budget_min_uah, budget_max_uah, personal_feed, updated_at
                FROM buyer_style_preferences
                WHERE buyer_id = :buyer
                """)
            .param("buyer", buyerId)
            .query((rs, n) -> new StylePreferences(
                strings(rs, "brands"), strings(rs, "colors"), strings(rs, "disliked_colors"),
                strings(rs, "styles"), strings(rs, "top_sizes"), strings(rs, "bottom_sizes"),
                strings(rs, "categories"), strings(rs, "fits"), strings(rs, "occasions"),
                (Integer) rs.getObject("budget_min_uah"), (Integer) rs.getObject("budget_max_uah"),
                rs.getBoolean("personal_feed"), Timestamps.instant(rs, "updated_at")))
            .optional();
    }

    /**
     * Inserts or replaces the buyer's row (the values are already checked by the service) and
     * returns it as stored. Lists go as JSON text: a Java array parameter would be expanded
     * into a list of «?».
     */
    StylePreferences save(UUID buyerId, StylePreferences p) {
        jdbc.sql("""
                INSERT INTO buyer_style_preferences
                    (buyer_id, brands, colors, disliked_colors, styles, top_sizes, bottom_sizes, categories, fits,
                     occasions, budget_min_uah, budget_max_uah, personal_feed, updated_at)
                VALUES (:buyer, %1$s, %2$s, %3$s, %4$s, %5$s, %6$s, %7$s, %8$s, %9$s, :min, :max, :personal, now())
                ON CONFLICT (buyer_id) DO UPDATE SET
                    brands = EXCLUDED.brands, colors = EXCLUDED.colors, disliked_colors = EXCLUDED.disliked_colors,
                    styles = EXCLUDED.styles, top_sizes = EXCLUDED.top_sizes, bottom_sizes = EXCLUDED.bottom_sizes,
                    categories = EXCLUDED.categories, fits = EXCLUDED.fits, occasions = EXCLUDED.occasions,
                    budget_min_uah = EXCLUDED.budget_min_uah, budget_max_uah = EXCLUDED.budget_max_uah,
                    personal_feed = EXCLUDED.personal_feed, updated_at = EXCLUDED.updated_at
                """.formatted(array("brands"), array("colors"), array("disliked"), array("styles"), array("top"),
                    array("bottom"), array("categories"), array("fits"), array("occasions")))
            .param("buyer", buyerId)
            .param("brands", json(p.brands()))
            .param("colors", json(p.colors()))
            .param("disliked", json(p.dislikedColors()))
            .param("styles", json(p.styles()))
            .param("top", json(p.topSizes()))
            .param("bottom", json(p.bottomSizes()))
            .param("categories", json(p.categories()))
            .param("fits", json(p.fits()))
            .param("occasions", json(p.occasions()))
            .param("min", p.budgetMinUah())
            .param("max", p.budgetMaxUah())
            .param("personal", p.personalFeed())
            .update();
        return find(buyerId).orElseThrow();
    }

    private static String array(String param) {
        return "ARRAY(SELECT jsonb_array_elements_text(CAST(:" + param + " AS jsonb)))";
    }

    private static String json(List<String> values) {
        return JSON.writeValueAsString(values);
    }

    private static List<String> strings(ResultSet rs, String column) throws SQLException {
        Array array = rs.getArray(column);
        return array == null ? List.of() : List.of((String[]) array.getArray());
    }
}
