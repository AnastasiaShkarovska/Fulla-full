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
import ua.fulla.products.ProductGender;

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
    /** A page of the feed: its cards and the keyset of the last one (null when it is the last page). */
    record Page(List<FeedCard> items, FeedCursor next) {}

    /**
     * Up to {@code limit} Published cards after {@code after} (null = from the start), in the
     * feed order above. The order is computed over the Published cards' IDs only; the details
     * are joined for the page's cards alone.
     */
    Page page(FeedCursor after, int limit) {
        return page(after, limit, null);
    }

    /**
     * Like {@link #page(FeedCursor, int)}, only the cards of one section: {@code gender} WOMEN or
     * MEN gives only that gender's cards (never the unisex ones); null gives every card.
     */
    Page page(FeedCursor after, int limit, ProductGender gender) {
        return page(after, limit, gender, null);
    }

    /**
     * Like {@link #page(FeedCursor, int, ProductGender)}, only the cards whose brand name (as
     * joined, INV-03) is one of {@code brandNames}; null = every brand.
     */
    Page page(FeedCursor after, int limit, ProductGender gender, List<String> brandNames) {
        List<Row> rows = jdbc.sql("""
                WITH ordered AS (
                    SELECT p.id,
                           ROW_NUMBER() OVER (PARTITION BY COALESCE(p.brand_id, p.source_brand_id)
                                              ORDER BY p.published_at, p.id) AS round,
                           md5(COALESCE(p.brand_id, p.source_brand_id)::text) AS brand_hash
                    FROM products p
                    LEFT JOIN brand_profiles obp ON obp.brand_id = p.brand_id
                    LEFT JOIN source_brands osb ON osb.id = p.source_brand_id
                    LEFT JOIN catalog_sources ocs ON ocs.id = p.source_id
                    WHERE p.status = 'published'
                      AND (CAST(:gender AS varchar) IS NULL OR p.gender = CAST(:gender AS varchar))
                      AND (NOT CAST(:byBrand AS boolean)
                           OR COALESCE(obp.name, ocs.marketplace_name, osb.name) IN (:brandNames))
                ), page AS (
                    SELECT * FROM ordered
                    WHERE CAST(:afterRound AS bigint) IS NULL
                       OR (round, brand_hash, id) > (CAST(:afterRound AS bigint), CAST(:afterHash AS text),
                                                    CAST(:afterId AS uuid))
                    ORDER BY round, brand_hash, id
                    LIMIT :limit
                )
                SELECT page.round, page.brand_hash,
                       p.id, p.name, COALESCE(bp.name, cs.marketplace_name, sb.name) AS brand_name,
                       CASE WHEN cs.marketplace_name IS NOT NULL AND sb.name <> cs.marketplace_name
                            THEN sb.name END AS collection_name,
                       p.price_uah,
                       p.photo_image_id, p.photo_url, p.product_url, p.category, p.gender,
                       COALESCE((SELECT array_to_string(array_agg(c.city_key), ',') FROM brand_store_cities c WHERE c.brand_id = p.brand_id), '') AS store_cities,
                       p.sizes::text AS sizes, p.colors::text AS colors, p.material, p.description, p.published_at
                FROM page
                JOIN products p ON p.id = page.id
                LEFT JOIN brand_profiles bp ON bp.brand_id = p.brand_id
                LEFT JOIN source_brands sb ON sb.id = p.source_brand_id
                LEFT JOIN catalog_sources cs ON cs.id = p.source_id
                ORDER BY page.round, page.brand_hash, page.id
                """)
            .param("gender", gender == null ? null : gender.key())
            .param("byBrand", brandNames != null)
            // IN () is not SQL: an unused one-element list when no brand is asked for.
            .param("brandNames", brandNames == null || brandNames.isEmpty() ? List.of("") : brandNames)
            .param("afterRound", after == null ? null : after.round())
            .param("afterHash", after == null ? null : after.brandHash())
            .param("afterId", after == null ? null : after.id())
            // One more than asked: tells whether another page follows.
            .param("limit", limit + 1)
            .query((rs, rowNum) -> new Row(mapRow(rs, rowNum),
                new FeedCursor(rs.getLong("round"), rs.getString("brand_hash"), rs.getObject("id", UUID.class))))
            .list();
        boolean more = rows.size() > limit;
        List<Row> shown = more ? rows.subList(0, limit) : rows;
        return new Page(shown.stream().map(Row::card).toList(), more ? shown.getLast().cursor() : null);
    }

    private record Row(FeedCard card, FeedCursor cursor) {}

    /**
     * The Published cards with these IDs, in the order of {@code ids} (the search's order);
     * an ID that is not Published (any more) is left out.
     */
    List<FeedCard> publishedByIds(List<UUID> ids) {
        if (ids.isEmpty()) {
            return List.of();
        }
        java.util.Map<UUID, FeedCard> byId = new java.util.HashMap<>();
        jdbc.sql("""
                SELECT p.id, p.name, COALESCE(bp.name, cs.marketplace_name, sb.name) AS brand_name,
                       CASE WHEN cs.marketplace_name IS NOT NULL AND sb.name <> cs.marketplace_name
                            THEN sb.name END AS collection_name,
                       p.price_uah,
                       p.photo_image_id, p.photo_url, p.product_url, p.category, p.gender,
                       COALESCE((SELECT array_to_string(array_agg(c.city_key), ',') FROM brand_store_cities c WHERE c.brand_id = p.brand_id), '') AS store_cities,
                       p.sizes::text AS sizes, p.colors::text AS colors, p.material, p.description, p.published_at
                FROM products p
                LEFT JOIN brand_profiles bp ON bp.brand_id = p.brand_id
                LEFT JOIN source_brands sb ON sb.id = p.source_brand_id
                LEFT JOIN catalog_sources cs ON cs.id = p.source_id
                WHERE p.status = 'published' AND p.id IN (:ids)
                """)
            .param("ids", ids)
            .query(FeedRepository::mapRow)
            .list()
            .forEach(card -> byId.put(card.id(), card));
        return ids.stream().map(byId::get).filter(java.util.Objects::nonNull).toList();
    }

    /** All Published cards: what {@code total} of a feed page says. */
    int countPublished() {
        return countPublished(null);
    }

    /** The Published cards of one section (only that gender); null = all of them. */
    int countPublished(ProductGender gender) {
        return countPublished(gender, null);
    }

    /** Like {@link #countPublished(ProductGender)}, only these brand names; null = every brand. */
    int countPublished(ProductGender gender, List<String> brandNames) {
        return jdbc.sql("""
                SELECT count(*) FROM products p
                LEFT JOIN brand_profiles bp ON bp.brand_id = p.brand_id
                LEFT JOIN source_brands sb ON sb.id = p.source_brand_id
                LEFT JOIN catalog_sources cs ON cs.id = p.source_id
                WHERE p.status = 'published'
                  AND (CAST(:gender AS varchar) IS NULL OR p.gender = CAST(:gender AS varchar))
                  AND (NOT CAST(:byBrand AS boolean)
                       OR COALESCE(bp.name, cs.marketplace_name, sb.name) IN (:brandNames))
                """)
            .param("gender", gender == null ? null : gender.key())
            .param("byBrand", brandNames != null)
            .param("brandNames", brandNames == null || brandNames.isEmpty() ? List.of("") : brandNames)
            .query(Integer.class)
            .single();
    }

    /** Every brand name (as joined, INV-03) that has a Published card, each spelling once. */
    List<String> publishedBrandNames() {
        return jdbc.sql("""
                SELECT DISTINCT COALESCE(bp.name, cs.marketplace_name, sb.name) AS brand_name
                FROM products p
                LEFT JOIN brand_profiles bp ON bp.brand_id = p.brand_id
                LEFT JOIN source_brands sb ON sb.id = p.source_brand_id
                LEFT JOIN catalog_sources cs ON cs.id = p.source_id
                WHERE p.status = 'published'
                """)
            .query(String.class)
            .list()
            .stream()
            .filter(java.util.Objects::nonNull)
            .toList();
    }

    /** Every (category, gender) pair that has a Published card. */
    List<String[]> publishedCategoryGenders() {
        return jdbc.sql("SELECT DISTINCT category, gender FROM products WHERE status = 'published'")
            .query((rs, rowNum) -> new String[] {rs.getString("category"), rs.getString("gender")})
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
            ProductGender.fromKey(rs.getString("gender")).orElse(ProductGender.UNISEX),
            storeCities(rs.getString("store_cities")),
            sizes == null ? null : JSON.readValue(sizes, SIZES),
            colors == null ? null : JSON.readValue(colors, COLORS),
            rs.getString("material"),
            rs.getString("description"),
            ua.fulla.common.Timestamps.instant(rs, "published_at"));
    }
}
