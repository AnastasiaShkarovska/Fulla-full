package ua.fulla.feed;

import static io.zonky.test.db.AutoConfigureEmbeddedDatabase.DatabaseProvider.ZONKY;
import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.jayway.jsonpath.JsonPath;
import io.zonky.test.db.AutoConfigureEmbeddedDatabase;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.test.web.servlet.MockMvc;

/**
 * ADR-0020: a marketplace source (Всі. Свої) is one brand in {@code GET /api/feed} and
 * {@code GET /api/brands}; its source brands are collections. The database is shared with other
 * tests, so every check looks only at this test's own names (a random suffix).
 */
@SpringBootTest
@AutoConfigureMockMvc
@AutoConfigureEmbeddedDatabase(provider = ZONKY)
class MarketplaceBrandTest {

    @Autowired
    MockMvc mvc;

    @Autowired
    JdbcClient jdbc;

    @Autowired
    BrandListRepository repository;

    @Autowired
    BrandClickRepository clicks;

    @Test
    void marketplaceCardsHaveTheMarketplaceAsBrandAndTheSourceBrandAsCollection() throws Exception {
        String market = unique("Всі. Свої");
        UUID source = source(market, "https://market.example.com/logo.png");
        String sil = importedCard(source, "SIL'");
        String tim = importedCard(source, "Tim Faden");
        // The importer's fallback brand is the marketplace's own name: no collection then.
        String own = importedCard(source, market);

        String json = feedJson();
        assertThat(card(json, sil)).containsEntry("brandName", market).containsEntry("collectionName", "SIL'");
        assertThat(card(json, tim)).containsEntry("brandName", market).containsEntry("collectionName", "Tim Faden");
        assertThat(card(json, own)).containsEntry("brandName", market).doesNotContainKey("collectionName");
    }

    @Test
    void otherSourcesKeepTheirBrandsAndHaveNoCollection() throws Exception {
        String solo = unique("Solo");
        String id = importedCard(source(null, null), solo);

        assertThat(card(feedJson(), id)).containsEntry("brandName", solo).doesNotContainKey("collectionName");
    }

    @Test
    void marketplaceIsOneBrandWithTheTotalCountAndTheSourceLogo() throws Exception {
        String market = unique("Всі. Свої");
        UUID source = source(market, "https://market.example.com/logo.png");
        String sil = unique("SIL'");
        importedCard(source, sil);
        importedCard(source, sil);
        String tim = unique("Tim Faden");
        importedCard(source, tim);

        String json = mvc.perform(get("/api/brands")).andExpect(status().isOk())
            .andReturn().getResponse().getContentAsString();
        List<Map<String, Object>> found = JsonPath.read(json, "$[?(@.name == '" + market + "')]");
        assertThat(found).hasSize(1);
        assertThat(found.get(0)).containsEntry("productCount", 3)
            .containsEntry("key", market.toLowerCase())
            // Tests run without profile dev: no source logos, like prod and ops.
            .containsEntry("logoUrl", null);
        List<String> names = JsonPath.read(json, "$[*].name");
        assertThat(names).as("collections are not brands").doesNotContain(sil, tim);

        // With the flag of application-dev.yml: the marketplace's own logo (it is the brand).
        BrandSummary dev = new BrandListService(repository, clicks, true).brands().stream()
            .filter(b -> b.name().equals(market)).findFirst().orElseThrow();
        assertThat(dev.logoUrl()).isEqualTo("https://market.example.com/logo.png");
        assertThat(dev.productCount()).isEqualTo(3);
    }

    @Test
    void collectionsStillTakeTurnsInTheFeed() throws Exception {
        // The rounds go by source brand: one collection never fills the start of the feed.
        UUID source = source(unique("Всі. Свої"), null);
        String a1 = importedCard(source, "Collection A");
        String a2 = importedCard(source, "Collection A");
        String b1 = importedCard(source, "Collection B");
        String b2 = importedCard(source, "Collection B");

        List<String> ids = JsonPath.read(feedJson(), "$.items[*].id");
        assertThat(Math.max(ids.indexOf(a1), ids.indexOf(b1)))
            .isLessThan(Math.min(ids.indexOf(a2), ids.indexOf(b2)));
    }

    // ---------- helpers ----------

    private static String unique(String name) {
        return name + " " + UUID.randomUUID().toString().substring(0, 8);
    }

    private String feedJson() throws Exception {
        return mvc.perform(get("/api/feed?limit=1000")).andExpect(status().isOk())
            .andReturn().getResponse().getContentAsString();
    }

    private static Map<String, Object> card(String json, String id) {
        List<Map<String, Object>> cards = JsonPath.read(json, "$.items[?(@.id=='" + id + "')]");
        assertThat(cards).as("card %s in the feed", id).hasSize(1);
        return cards.get(0);
    }

    private UUID source(String marketplaceName, String logoUrl) {
        String code = "t-" + UUID.randomUUID().toString().substring(0, 8);
        return jdbc.sql("""
                INSERT INTO catalog_sources (code, base_url, logo_url, marketplace_name)
                VALUES (:code, :baseUrl, :logoUrl, :marketplaceName) RETURNING id
                """)
            .param("code", code).param("baseUrl", "https://" + code + ".example.com")
            .param("logoUrl", logoUrl).param("marketplaceName", marketplaceName)
            .query(UUID.class).single();
    }

    /** A Published imported card of this source brand; returns its ID. */
    private String importedCard(UUID sourceId, String brandName) {
        UUID sourceBrand = jdbc.sql("""
                INSERT INTO source_brands (source_id, name) VALUES (:s, :name)
                ON CONFLICT (source_id, name) DO UPDATE SET name = EXCLUDED.name RETURNING id
                """)
            .param("s", sourceId).param("name", brandName).query(UUID.class).single();
        return jdbc.sql("""
                INSERT INTO products (name, price_uah, photo_url, product_url, status, published_at,
                                      source_id, source_brand_id, external_id, last_synced_at)
                VALUES ('Сукня', 1000, 'https://cdn.example.com/a.jpg', 'https://shop.example.com/a',
                        'published', now(), :s, :b, :e, now())
                RETURNING id
                """)
            .param("s", sourceId).param("b", sourceBrand).param("e", UUID.randomUUID().toString())
            .query(UUID.class).single().toString();
    }
}
