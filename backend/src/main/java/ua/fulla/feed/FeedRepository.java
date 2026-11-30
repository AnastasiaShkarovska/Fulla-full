package ua.fulla.feed;

import java.sql.ResultSet;
import java.sql.SQLException;
import java.util.List;
import java.util.UUID;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Repository;
import tools.jackson.core.type.TypeReference;
import tools.jackson.databind.json.JsonMapper;
import ua.fulla.common.CityDirectory;

/** Public reads of {@code products}: only Published cards (INV-01). */
@Repository
class FeedRepository {

    private static final JsonMapper JSON = JsonMapper.builder().build();
    private static final TypeReference<List<FeedCard.Size>> SIZES = new TypeReference<>() {};
    private static final TypeReference<List<FeedCard.Color>> COLORS = new TypeReference<>() {};

    private final JdbcClient jdbc;

    FeedRepository(JdbcClient jdbc) {
        this.jdbc = jdbc;
    }

    /**
     * All Published cards, brands and sources mixed: round by round, every brand gives its next
     * card ({@code published_at, id} within a brand), so the feed is never a long run of one
     * brand or one import source. Inside a round the brands are ordered by a hash of their ID:
     * stable between requests (the client shows the first card it hasn't seen), but not grouped
     * by source. The brand name is joined, never stored (INV-03): from the brand profile or, for
     * imported cards, from the source brand (data-model.md §5.3). A marketplace source (ADR-0020)
     * is one brand: its name is the brand, its source brand the collection (left out when it is
     * the marketplace's own name). The rounds still go by source brand, so one collection never
     * fills the feed.
     */
    List<FeedCard> listPublished() {
        return jdbc.sql("""
                SELECT p.id, p.name, COALESCE(bp.name, cs.marketplace_name, sb.name) AS brand_name,
                       CASE WHEN cs.marketplace_name IS NOT NULL AND sb.name <> cs.marketplace_name
                            THEN sb.name END AS collection_name,
                       p.price_uah,
                       p.photo_image_id, p.photo_url, p.product_url, p.category,
                       COALESCE((SELECT array_to_string(array_agg(c.city_key), ',') FROM brand_store_cities c WHERE c.brand_id = p.brand_id), '') AS store_cities,
                       p.sizes::text AS sizes, p.colors::text AS colors, p.material, p.description
                FROM products p
                LEFT JOIN brand_profiles bp ON bp.brand_id = p.brand_id
                LEFT JOIN source_brands sb ON sb.id = p.source_brand_id
                LEFT JOIN catalog_sources cs ON cs.id = p.source_id
                WHERE p.status = 'published'
                ORDER BY ROW_NUMBER() OVER (PARTITION BY COALESCE(p.brand_id, p.source_brand_id)
                                            ORDER BY p.published_at, p.id),
                         md5(COALESCE(p.brand_id, p.source_brand_id)::text),
                         p.id
                """)
            .query(FeedRepository::mapRow)
            .list();
    }

    /** {@code "lviv,kyiv"} → directory order; an empty text → []. */
    static List<String> storeCities(String joined) {
        return joined == null || joined.isEmpty() ? List.of()
            : CityDirectory.sorted(List.of(joined.split(",")));
    }

    private static FeedCard mapRow(ResultSet rs, int rowNum) throws SQLException {
        UUID photoImageId = rs.getObject("photo_image_id", UUID.class);
        // photoUrl is what an <img> loads: the uploaded image or the brand's https:// URL.
        String photoUrl = photoImageId != null ? "/api/images/" + photoImageId : rs.getString("photo_url");
        String sizes = rs.getString("sizes");
        String colors = rs.getString("colors");
        return new FeedCard(
            rs.getObject("id", UUID.class),
            rs.getString("name"),
            rs.getString("brand_name"),
            rs.getString("collection_name"),
            rs.getInt("price_uah"),
            photoUrl,
            rs.getString("product_url"),
            rs.getString("category"),
            storeCities(rs.getString("store_cities")),
            sizes == null ? null : JSON.readValue(sizes, SIZES),
            colors == null ? null : JSON.readValue(colors, COLORS),
            rs.getString("material"),
            rs.getString("description"));
    }
}
