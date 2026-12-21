package ua.fulla.feed;

import java.time.Instant;
import java.util.Collection;
import java.util.List;
import java.util.Set;
import java.util.UUID;
import java.util.stream.Collectors;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Repository;
import tools.jackson.core.type.TypeReference;
import tools.jackson.databind.json.JsonMapper;
import ua.fulla.common.Timestamps;
import ua.fulla.products.ProductColor;
import ua.fulla.products.ProductSize;
import ua.fulla.products.Sale;

/**
 * SQL of the product search (ADR-0025, api.md §2.2 «Search»). Only Published cards, like
 * {@code GET /api/feed}. Every value from the query is a bound parameter: the words reach
 * {@code to_tsquery} only as letters and digits joined by our own operators.
 */
@Repository
class SearchRepository {

    /** At most this many matches are ranked, filtered and counted per query. */
    static final int MAX_MATCHES = 5000;
    /**
     * pg_trgm word similarity from which a misspelt word still matches (default 0.6 is too strict
     * for short words: «сукян» ~ «сукня» is 0.5).
     */
    static final String WORD_SIMILARITY = "0.45";

    private static final JsonMapper JSON = JsonMapper.builder().build();
    private static final TypeReference<List<ProductSize>> SIZES = new TypeReference<>() {};
    private static final TypeReference<List<ProductColor>> COLORS = new TypeReference<>() {};

    /** A brand of the catalogue with Published cards: an account brand, a source brand or a marketplace. */
    record BrandRow(Kind kind, UUID id, String name, String marketplaceName, int productCount) {
        enum Kind { ACCOUNT, SOURCE, MARKETPLACE }
    }

    /** One matching card, light: what ranking, filters, facets and sorting need. */
    record Hit(UUID id, double score, int priceUah, Instant publishedAt, String category, String brandName,
            String collectionName, List<ProductSize> sizes, List<ProductColor> colors, String name,
            /** The brand's sale in whole percent while it is on, else 0 (products.Sale). */
            int discountPercent,
            /** ADR-0036: the card's first publication (never reset); «Новинки» filter and sort by it. */
            Instant firstPublishedAt,
            /** The card's seasons (SeasonClothes over its name, category, composition, description). */
            Set<Season> seasons) {

        Hit(UUID id, double score, int priceUah, Instant publishedAt, String category, String brandName,
                String collectionName, List<ProductSize> sizes, List<ProductColor> colors, String name) {
            this(id, score, priceUah, publishedAt, category, brandName, collectionName, sizes, colors, name, 0,
                null);
        }

        Hit(UUID id, double score, int priceUah, Instant publishedAt, String category, String brandName,
                String collectionName, List<ProductSize> sizes, List<ProductColor> colors, String name,
                int discountPercent, Instant firstPublishedAt) {
            this(id, score, priceUah, publishedAt, category, brandName, collectionName, sizes, colors, name,
                discountPercent, firstPublishedAt, SeasonClothes.of(category, name));
        }
    }

    /** The text side of a query; empty strings mean «none». */
    record TextQuery(String tsqAll, String tsqRest, String text, String rest) {}

    private final JdbcClient jdbc;

    SearchRepository(JdbcClient jdbc) {
        this.jdbc = jdbc;
    }

    List<BrandRow> brands() {
        return jdbc.sql("""
                SELECT 'ACCOUNT' AS kind, bp.brand_id AS id, bp.name, NULL AS marketplace_name, count(*) AS n
                FROM products p JOIN brand_profiles bp ON bp.brand_id = p.brand_id
                WHERE p.status = 'published' GROUP BY bp.brand_id, bp.name
                UNION ALL
                SELECT 'SOURCE', sb.id, sb.name, cs.marketplace_name, count(*)
                FROM products p JOIN source_brands sb ON sb.id = p.source_brand_id
                JOIN catalog_sources cs ON cs.id = p.source_id
                WHERE p.status = 'published' GROUP BY sb.id, sb.name, cs.marketplace_name
                UNION ALL
                SELECT 'MARKETPLACE', cs.id, cs.marketplace_name, NULL, count(*)
                FROM products p JOIN catalog_sources cs ON cs.id = p.source_id
                WHERE p.status = 'published' AND cs.marketplace_name IS NOT NULL
                GROUP BY cs.id, cs.marketplace_name
                """)
            .query((rs, rowNum) -> new BrandRow(BrandRow.Kind.valueOf(rs.getString("kind")),
                rs.getObject("id", UUID.class), rs.getString("name"), rs.getString("marketplace_name"), rs.getInt("n")))
            .list();
    }

    /**
     * The Published cards that match: every word in the full-text index (prefixes, synonyms,
     * Latin skeletons), or the whole query similar to a word run of the card's text (typos), or
     * the card belongs to a matched brand/collection and the other words match. Best first.
     */
    List<Hit> match(TextQuery q, Collection<UUID> accountBrands, Collection<UUID> sourceBrands,
            Collection<UUID> marketplaces, String gender) {
        // Only for this transaction (SearchService is @Transactional): the threshold of «<%».
        jdbc.sql("SELECT set_config('pg_trgm.word_similarity_threshold', '" + WORD_SIMILARITY + "', true)")
            .query().singleRow();
        return jdbc.sql("""
                SELECT p.id, p.name, """ + Sale.priceSql("p") + """
                        AS price_uah, """ + Sale.percentSql("p") + """
                        AS discount_percent, p.published_at, p.first_published_at, p.category, p.material, p.description, p.sizes::text AS sizes, p.colors::text AS colors,
                       COALESCE(bp.name, cs.marketplace_name, sb.name) AS brand_name,
                       CASE WHEN cs.marketplace_name IS NOT NULL AND sb.name <> cs.marketplace_name
                            THEN sb.name END AS collection_name,
                       ( CASE WHEN :tsqAll <> '' AND p.search_vector IS NOT NULL
                              THEN ts_rank_cd('{0.1,0.3,0.6,1.0}', p.search_vector, to_tsquery('simple', :tsqAll)) * 2
                              ELSE 0 END
                         + word_similarity(:text, COALESCE(p.search_text, ''))
                         + CASE WHEN brand.matched THEN 1.5 ELSE 0 END ) AS score
                FROM products p
                LEFT JOIN brand_profiles bp ON bp.brand_id = p.brand_id
                LEFT JOIN source_brands sb ON sb.id = p.source_brand_id
                LEFT JOIN catalog_sources cs ON cs.id = p.source_id
                CROSS JOIN LATERAL (SELECT (p.brand_id = ANY(CAST(:accountBrands AS uuid[]))
                                            OR p.source_brand_id = ANY(CAST(:sourceBrands AS uuid[]))
                                            OR p.source_id = ANY(CAST(:marketplaces AS uuid[]))) IS TRUE AS matched) brand
                WHERE p.status = 'published'
                  AND (:gender = '' OR p.gender = :gender)
                  AND ( (:tsqAll <> '' AND p.search_vector @@ to_tsquery('simple', CASE WHEN :tsqAll = '' THEN 'x' ELSE :tsqAll END))
                        OR (:text <> '' AND :text <% p.search_text)
                        OR (brand.matched AND (:tsqRest = ''
                              OR p.search_vector @@ to_tsquery('simple', CASE WHEN :tsqRest = '' THEN 'x' ELSE :tsqRest END)
                              OR :rest <% p.search_text)) )
                ORDER BY score DESC, p.id
                LIMIT :max
                """)
            .param("tsqAll", q.tsqAll())
            .param("tsqRest", q.tsqRest())
            .param("text", q.text())
            .param("rest", q.rest())
            .param("accountBrands", array(accountBrands))
            .param("sourceBrands", array(sourceBrands))
            .param("marketplaces", array(marketplaces))
            .param("gender", gender)
            .param("max", MAX_MATCHES)
            .query((rs, rowNum) -> {
                String sizes = rs.getString("sizes");
                String colors = rs.getString("colors");
                return new Hit(rs.getObject("id", UUID.class), rs.getDouble("score"), rs.getInt("price_uah"),
                    Timestamps.instant(rs, "published_at"), rs.getString("category"), rs.getString("brand_name"),
                    rs.getString("collection_name"),
                    sizes == null ? List.of() : JSON.readValue(sizes, SIZES),
                    colors == null ? List.of() : JSON.readValue(colors, COLORS), rs.getString("name"),
                    rs.getInt("discount_percent"), Timestamps.instant(rs, "first_published_at"),
                    SeasonClothes.of(rs.getString("category"), rs.getString("name"), rs.getString("material"),
                        rs.getString("description")));
            })
            .list();
    }

    /** Every Published card whose brand sale is on («Акції»), in the shape of a match. */
    List<Hit> onSale(String gender) {
        return jdbc.sql("""
                SELECT p.id, p.name, """ + Sale.priceSql("p") + """
                        AS price_uah, """ + Sale.percentSql("p") + """
                        AS discount_percent, p.published_at, p.first_published_at, p.category, p.material, p.description, p.sizes::text AS sizes,
                       p.colors::text AS colors,
                       COALESCE(bp.name, cs.marketplace_name, sb.name) AS brand_name,
                       CASE WHEN cs.marketplace_name IS NOT NULL AND sb.name <> cs.marketplace_name
                            THEN sb.name END AS collection_name
                FROM products p
                LEFT JOIN brand_profiles bp ON bp.brand_id = p.brand_id
                LEFT JOIN source_brands sb ON sb.id = p.source_brand_id
                LEFT JOIN catalog_sources cs ON cs.id = p.source_id
                WHERE p.status = 'published' AND (:gender = '' OR p.gender = :gender)
                  AND """ + Sale.activeSql("p") + """

                LIMIT :max
                """)
            .param("gender", gender)
            .param("max", MAX_MATCHES)
            .query((rs, rowNum) -> {
                String sizes = rs.getString("sizes");
                String colors = rs.getString("colors");
                return new Hit(rs.getObject("id", UUID.class), 0, rs.getInt("price_uah"),
                    Timestamps.instant(rs, "published_at"), rs.getString("category"), rs.getString("brand_name"),
                    rs.getString("collection_name"),
                    sizes == null ? List.of() : JSON.readValue(sizes, SIZES),
                    colors == null ? List.of() : JSON.readValue(colors, COLORS), rs.getString("name"),
                    rs.getInt("discount_percent"), Timestamps.instant(rs, "first_published_at"),
                    SeasonClothes.of(rs.getString("category"), rs.getString("name"), rs.getString("material"),
                        rs.getString("description")));
            })
            .list();
    }

    /**
     * ADR-0036 «Новинки» without a query: every Published card first published within the last
     * {@code days} days, in the shape of a match.
     */
    List<Hit> firstPublishedWithin(String gender, int days) {
        return jdbc.sql("""
                SELECT p.id, p.name, """ + Sale.priceSql("p") + """
                        AS price_uah, """ + Sale.percentSql("p") + """
                        AS discount_percent, p.published_at, p.first_published_at, p.category, p.material, p.description, p.sizes::text AS sizes,
                       p.colors::text AS colors,
                       COALESCE(bp.name, cs.marketplace_name, sb.name) AS brand_name,
                       CASE WHEN cs.marketplace_name IS NOT NULL AND sb.name <> cs.marketplace_name
                            THEN sb.name END AS collection_name
                FROM products p
                LEFT JOIN brand_profiles bp ON bp.brand_id = p.brand_id
                LEFT JOIN source_brands sb ON sb.id = p.source_brand_id
                LEFT JOIN catalog_sources cs ON cs.id = p.source_id
                WHERE p.status = 'published' AND (:gender = '' OR p.gender = :gender)
                  AND p.first_published_at > now() - make_interval(days => :days)
                ORDER BY p.first_published_at DESC, p.id
                LIMIT :max
                """)
            .param("gender", gender)
            .param("days", days)
            .param("max", MAX_MATCHES)
            .query((rs, rowNum) -> {
                String sizes = rs.getString("sizes");
                String colors = rs.getString("colors");
                return new Hit(rs.getObject("id", UUID.class), 0, rs.getInt("price_uah"),
                    Timestamps.instant(rs, "published_at"), rs.getString("category"), rs.getString("brand_name"),
                    rs.getString("collection_name"),
                    sizes == null ? List.of() : JSON.readValue(sizes, SIZES),
                    colors == null ? List.of() : JSON.readValue(colors, COLORS), rs.getString("name"),
                    rs.getInt("discount_percent"), Timestamps.instant(rs, "first_published_at"),
                    SeasonClothes.of(rs.getString("category"), rs.getString("name"), rs.getString("material"),
                        rs.getString("description")));
            })
            .list();
    }

    /** Published cards whose brand sale is on now: whether «Акції» is shown in the menus. */
    int countOnSale() {
        return jdbc.sql("SELECT count(*) FROM products p WHERE p.status = 'published' AND " + Sale.activeSql("p"))
            .query(Integer.class)
            .single();
    }

    /** A PostgreSQL array literal of UUIDs (only UUIDs: nothing from the user reaches it). */
    private static String array(Collection<UUID> ids) {
        return ids.stream().map(UUID::toString).collect(Collectors.joining(",", "{", "}"));
    }
}
