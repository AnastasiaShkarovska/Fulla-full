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
import ua.fulla.products.Sale;

/** Public reads of {@code products}: only Published cards (INV-01). */
@Repository
class FeedRepository {

    private static final JsonMapper JSON = JsonMapper.builder().build();
    private static final TypeReference<List<FeedCard.Size>> SIZES = new TypeReference<>() {};
    private static final TypeReference<List<FeedCard.Color>> COLORS = new TypeReference<>() {};

    /** The price to pay now and the brand's sale while it is on (products.Sale). */
    static final String SALE_COLUMNS = Sale.priceSql("p") + " AS price_uah, " + Sale.oldPriceSql("p")
        + " AS old_price_uah, " + Sale.endsAtSql("p") + " AS sale_ends_at";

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
                       """ + SALE_COLUMNS + """
                       , p.photo_image_id, p.photo_url, p.product_url, p.category, p.gender,
                       COALESCE((SELECT array_to_string(array_agg(c.city_key), ',') FROM brand_store_cities c WHERE c.brand_id = p.brand_id), '') AS store_cities,
                       p.sizes::text AS sizes, p.colors::text AS colors, p.material, p.description, p.published_at, p.first_published_at,
                       p.model_key, COALESCE(p.brand_id, p.source_brand_id) AS owner_id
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
        return new Page(withReviews(withModels(shown.stream().map(Row::card).toList())),
            more ? shown.getLast().cursor() : null);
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
                       """ + SALE_COLUMNS + """
                       , p.photo_image_id, p.photo_url, p.product_url, p.category, p.gender,
                       COALESCE((SELECT array_to_string(array_agg(c.city_key), ',') FROM brand_store_cities c WHERE c.brand_id = p.brand_id), '') AS store_cities,
                       p.sizes::text AS sizes, p.colors::text AS colors, p.material, p.description, p.published_at, p.first_published_at,
                       p.model_key, COALESCE(p.brand_id, p.source_brand_id) AS owner_id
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
        return withReviews(withModels(ids.stream().map(byId::get).filter(java.util.Objects::nonNull).toList()));
    }

    /**
     * «Доповни образ» (CompleteTheLook): the Published cards of these categories in the section of
     * {@code gender} — WOMEN or MEN: that gender and unisex; null (or UNISEX): every card. Only
     * what the rules read: no description, no model colours.
     */
    List<CompleteTheLook.Item> lookCandidates(List<String> categories, ProductGender gender) {
        if (categories.isEmpty()) {
            return List.of();
        }
        String section = gender == null || gender == ProductGender.UNISEX ? null : gender.key();
        return jdbc.sql("""
                SELECT p.id, p.name, p.category, """ + Sale.priceSql("p") + """
                        AS price_uah, p.sizes::text AS sizes, p.colors::text AS colors,
                       COALESCE(CASE WHEN cs.marketplace_name IS NOT NULL AND sb.name <> cs.marketplace_name
                                     THEN sb.name END,
                                bp.name, cs.marketplace_name, sb.name) AS brand_key,
                       p.model_key, COALESCE(p.brand_id, p.source_brand_id) AS owner_id
                FROM products p
                LEFT JOIN brand_profiles bp ON bp.brand_id = p.brand_id
                LEFT JOIN source_brands sb ON sb.id = p.source_brand_id
                LEFT JOIN catalog_sources cs ON cs.id = p.source_id
                WHERE p.status = 'published' AND p.category IN (:categories)
                  AND (CAST(:section AS varchar) IS NULL OR p.gender IN (CAST(:section AS varchar), 'unisex'))
                """)
            .param("categories", categories)
            .param("section", section)
            .query((rs, rowNum) -> {
                String sizes = rs.getString("sizes");
                String colors = rs.getString("colors");
                return new CompleteTheLook.Item(rs.getObject("id", UUID.class), rs.getString("name"),
                    rs.getString("category"), rs.getInt("price_uah"), rs.getString("brand_key"),
                    modelId(rs.getString("owner_id"), rs.getString("model_key")),
                    colors == null ? List.of() : JSON.readValue(colors, COLORS),
                    sizes == null ? List.of() : JSON.readValue(sizes, SIZES));
            })
            .list();
    }

    /**
     * «Для тебе» (Recommendations): every Published card with what the rules read — the
     * CompleteTheLook item, the brand name the buyer sees, the gender and when it was published.
     */
    List<Recommendations.Card> recommendationCards() {
        return jdbc.sql("""
                SELECT p.id, p.name, p.category, """ + Sale.priceSql("p") + """
                        AS price_uah, p.sizes::text AS sizes, p.colors::text AS colors,
                       COALESCE(CASE WHEN cs.marketplace_name IS NOT NULL AND sb.name <> cs.marketplace_name
                                     THEN sb.name END,
                                bp.name, cs.marketplace_name, sb.name) AS brand_key,
                       COALESCE(bp.name, cs.marketplace_name, sb.name) AS brand_name,
                       p.gender, p.published_at,
                       p.model_key, COALESCE(p.brand_id, p.source_brand_id) AS owner_id
                FROM products p
                LEFT JOIN brand_profiles bp ON bp.brand_id = p.brand_id
                LEFT JOIN source_brands sb ON sb.id = p.source_brand_id
                LEFT JOIN catalog_sources cs ON cs.id = p.source_id
                WHERE p.status = 'published'
                ORDER BY p.published_at, p.id
                """)
            .query((rs, rowNum) -> {
                String sizes = rs.getString("sizes");
                String colors = rs.getString("colors");
                var item = new CompleteTheLook.Item(rs.getObject("id", UUID.class), rs.getString("name"),
                    rs.getString("category"), rs.getInt("price_uah"), rs.getString("brand_key"),
                    modelId(rs.getString("owner_id"), rs.getString("model_key")),
                    colors == null ? List.of() : JSON.readValue(colors, COLORS),
                    sizes == null ? List.of() : JSON.readValue(sizes, SIZES));
                return new Recommendations.Card(item, rs.getString("brand_name"),
                    ProductGender.fromKey(rs.getString("gender")).orElse(ProductGender.UNISEX),
                    ua.fulla.common.Timestamps.instant(rs, "published_at"));
            })
            .list();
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

    /** One (category, gender) pair and its number of Published cards. */
    record CategoryGenderCount(String category, String gender, int count) {}

    /** The Published cards per (category, gender) pair («Каталог» in the header). */
    List<CategoryGenderCount> publishedCategoryGenderCounts() {
        return jdbc.sql("""
                SELECT category, gender, count(*) AS n FROM products
                WHERE status = 'published' GROUP BY category, gender
                """)
            .query((rs, rowNum) -> new CategoryGenderCount(rs.getString("category"), rs.getString("gender"),
                rs.getInt("n")))
            .list();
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
            ua.fulla.common.Timestamps.instant(rs, "published_at"),
            ua.fulla.common.Timestamps.instant(rs, "first_published_at"))
            .withSale((Integer) rs.getObject("old_price_uah"), ua.fulla.common.Timestamps.instant(rs, "sale_ends_at"))
            // The stored key for now: withModels() keeps it only for a real model.
            .withModel(modelId(rs.getString("owner_id"), rs.getString("model_key")), null);
    }

    /**
     * Product reviews on the cards («★ 4.6 · 12»): the published reviews' count and average of
     * every card of the page, in one query.
     */
    List<FeedCard> withReviews(List<FeedCard> cards) {
        if (cards.isEmpty()) {
            return cards;
        }
        record Stats(int count, Double average) {}
        java.util.Map<UUID, Stats> stats = new java.util.HashMap<>();
        jdbc.sql("""
                SELECT product_id, count(*) AS n, round(avg(rating), 1) AS average
                FROM product_reviews
                WHERE status = 'published' AND product_id = ANY(CAST(string_to_array(:ids, ',') AS uuid[]))
                GROUP BY product_id
                """)
            .param("ids", String.join(",", cards.stream().map(card -> card.id().toString()).toList()))
            .query((rs, n) -> stats.put(rs.getObject("product_id", UUID.class),
                new Stats(rs.getInt("n"), rs.getBigDecimal("average").doubleValue())))
            .list();
        return cards.stream()
            .map(card -> {
                Stats s = stats.get(card.id());
                return s == null ? card : card.withReviews(s.count(), s.average());
            })
            .toList();
    }

    /** The model a card's key names: its owner (brand or source brand) and the key; null without a key. */
    static String modelId(String ownerId, String modelKey) {
        return ownerId == null || modelKey == null ? null : ownerId + "|" + modelKey;
    }

    /**
     * Colour switching: each card whose key makes a model gets the model's colours, the others
     * lose the key. A model is two or more cards of one owner with the same key and different
     * colours (the first colour of each card), at least one of them Published. Besides the
     * Published cards, a colour of a product the import split by colour ({@code g:} key) whose
     * card is a Draft because nothing of it can be ordered — still in the source, synced in the
     * last three days — is listed as not available, with the data to show it.
     */
    List<FeedCard> withModels(List<FeedCard> cards) {
        java.util.Set<String> keys = new java.util.HashSet<>();
        for (FeedCard card : cards) {
            if (card.modelKey() != null) {
                keys.add(card.modelKey().substring(card.modelKey().indexOf('|') + 1));
            }
        }
        if (keys.isEmpty()) {
            return cards;
        }
        java.util.Map<String, List<Member>> models = new java.util.LinkedHashMap<>();
        jdbc.sql("""
                SELECT p.id, p.status, p.name, p.price_uah, p.photo_image_id, p.photo_url, p.product_url,
                       p.sizes::text AS sizes, p.colors::text AS colors, p.model_key,
                       COALESCE(p.brand_id, p.source_brand_id) AS owner_id
                FROM products p
                WHERE p.model_key IN (:keys)
                  AND (p.status = 'published'
                       OR (p.source_id IS NOT NULL AND p.model_key LIKE 'g:%'
                           AND p.last_synced_at > now() - interval '3 days'))
                ORDER BY COALESCE(p.published_at, p.created_at), p.id
                """)
            .param("keys", List.copyOf(keys))
            .query((rs, rowNum) -> {
                UUID photoImageId = rs.getObject("photo_image_id", UUID.class);
                String sizes = rs.getString("sizes");
                String colors = rs.getString("colors");
                return new Member(modelId(rs.getString("owner_id"), rs.getString("model_key")),
                    rs.getObject("id", UUID.class), "published".equals(rs.getString("status")), rs.getString("name"),
                    rs.getInt("price_uah"),
                    photoImageId != null ? "/api/images/" + photoImageId : rs.getString("photo_url"),
                    rs.getString("product_url"),
                    sizes == null ? List.of() : JSON.readValue(sizes, SIZES),
                    colors == null ? List.of() : JSON.readValue(colors, COLORS));
            })
            .list()
            .forEach(member -> models.computeIfAbsent(member.modelId(), k -> new java.util.ArrayList<>()).add(member));
        java.util.Map<String, List<FeedCard.ModelColor>> colorsByModel = new java.util.HashMap<>();
        models.forEach((id, members) -> {
            List<FeedCard.ModelColor> colors = modelColors(members);
            if (colors != null) {
                colorsByModel.put(id, colors);
            }
        });
        return cards.stream().map(card -> {
            List<FeedCard.ModelColor> colors = card.modelKey() == null ? null : colorsByModel.get(card.modelKey());
            return colors == null ? card.withModel(null, null) : card.withModel(card.modelKey(), colors);
        }).toList();
    }

    /** A card of a model as {@link #withModels} reads it. */
    record Member(String modelId, UUID id, boolean published, String name, int priceUah, String photoUrl,
            String productUrl, List<FeedCard.Size> sizes, List<FeedCard.Color> colors) {}

    /**
     * The colours of a model, or null when the cards make none: fewer than two, none Published, a
     * card without a colour, or two cards with the same colour (two models with the same name).
     * The cards' own colours first, in the cards' order; then the colours some card lists after
     * its own (they have no card: shown, not clickable).
     */
    static List<FeedCard.ModelColor> modelColors(List<Member> members) {
        if (members.size() < 2 || members.stream().noneMatch(Member::published)) {
            return null;
        }
        java.util.Set<String> own = new java.util.HashSet<>();
        List<FeedCard.ModelColor> result = new java.util.ArrayList<>();
        for (Member member : members) {
            if (member.colors().isEmpty() || member.colors().getFirst().name() == null) {
                return null;
            }
            FeedCard.Color color = member.colors().getFirst();
            String key = color.name().strip().toLowerCase(java.util.Locale.ROOT);
            if (!own.add(key)) {
                return null;
            }
            boolean available = member.published()
                && (member.sizes().isEmpty() || member.sizes().stream().anyMatch(FeedCard.Size::available));
            result.add(member.published()
                ? new FeedCard.ModelColor(key, color.name(), color.hex(), member.id(), member.photoUrl(), available,
                    null, null, null, null)
                : new FeedCard.ModelColor(key, color.name(), color.hex(), member.id(), member.photoUrl(), false,
                    member.name(), member.priceUah(), member.productUrl(),
                    member.sizes().stream().map(s -> new FeedCard.Size(s.label(), false, null)).toList()));
        }
        java.util.Set<String> listed = new java.util.HashSet<>(own);
        for (Member member : members) {
            for (FeedCard.Color color : member.colors().subList(1, member.colors().size())) {
                if (color.name() != null && listed.add(color.name().strip().toLowerCase(java.util.Locale.ROOT))) {
                    result.add(new FeedCard.ModelColor(color.name().strip().toLowerCase(java.util.Locale.ROOT),
                        color.name(), color.hex(), null, null, false, null, null, null, null));
                }
            }
        }
        return List.copyOf(result);
    }
}
