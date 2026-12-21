package ua.fulla.feed;

import static io.zonky.test.db.AutoConfigureEmbeddedDatabase.DatabaseProvider.ZONKY;
import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.csrf;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.jayway.jsonpath.JsonPath;
import io.zonky.test.db.AutoConfigureEmbeddedDatabase;
import java.time.Duration;
import java.time.Instant;
import java.time.OffsetDateTime;
import java.util.ArrayList;
import java.util.List;
import java.util.UUID;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.http.MediaType;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.mock.web.MockHttpSession;
import org.springframework.test.web.servlet.MockMvc;
import ua.fulla.common.NewArrivals;
import ua.fulla.products.ImportedCard;
import ua.fulla.products.ProductCategory;
import ua.fulla.products.ProductColor;
import ua.fulla.products.ProductGender;
import ua.fulla.products.ProductService;
import ua.fulla.products.ProductSize;

/**
 * «Новинки» (ADR-0036): one rule — first published within the last 14 days — on
 * {@code products.first_published_at}, which only the FIRST publication sets. The database is
 * shared with other tests: the search checks filter by a brand no other test uses.
 */
@SpringBootTest
@AutoConfigureMockMvc
@AutoConfigureEmbeddedDatabase(provider = ZONKY)
class NewArrivalsTest {

    @Autowired
    MockMvc mvc;

    @Autowired
    JdbcClient jdbc;

    @Autowired
    ProductService products;

    UUID source;
    UUID sourceBrand;
    String brandKey;

    @BeforeEach
    void source() {
        String code = "n-" + UUID.randomUUID().toString().substring(0, 8);
        source = jdbc.sql("INSERT INTO catalog_sources (code, base_url) VALUES (:c, :u) RETURNING id")
            .param("c", code).param("u", "https://" + code + ".example.com").query(UUID.class).single();
        String name = "Nova " + code;
        sourceBrand = jdbc.sql("INSERT INTO source_brands (source_id, name) VALUES (:s, :n) RETURNING id")
            .param("s", source).param("n", name).query(UUID.class).single();
        brandKey = BrandKey.of(name);
    }

    // ---------- the rule ----------

    @Test
    void aCardIsNewForFourteenDaysAfterItsFirstPublication() {
        Instant now = Instant.parse("2027-01-20T12:00:00Z");
        Instant fourteenDaysAgo = now.minus(Duration.ofDays(14));
        assertThat(NewArrivals.NEW_ARRIVAL_DAYS).isEqualTo(14);
        assertThat(NewArrivals.isNew(now, now)).as("published this moment").isTrue();
        assertThat(NewArrivals.isNew(fourteenDaysAgo.plusSeconds(1), now)).as("a second inside").isTrue();
        assertThat(NewArrivals.isNew(fourteenDaysAgo, now)).as("exactly 14 days: no longer new").isFalse();
        assertThat(NewArrivals.isNew(fourteenDaysAgo.minusSeconds(1), now)).isFalse();
        assertThat(NewArrivals.isNew(null, now)).as("never published").isFalse();
        assertThat(NewArrivals.newUntil(fourteenDaysAgo)).isEqualTo(now);
        assertThat(NewArrivals.newUntil(null)).isNull();
    }

    @Test
    void thePageWidensToThirtyDaysWhileFewerThanTwelveAreNew() {
        assertThat(NewArrivals.windowDays(0)).isEqualTo(30);
        assertThat(NewArrivals.windowDays(11)).isEqualTo(30);
        assertThat(NewArrivals.windowDays(12)).isEqualTo(14);
        assertThat(NewArrivals.windowDays(40)).isEqualTo(14);
    }

    // ---------- a brand's card: republishing ----------

    @Test
    void theFirstPublicationMakesABrandCardNewWithItsDate() throws Exception {
        Brand brand = brand();
        String id = createCard(brand);
        mvc.perform(get("/api/brand/products").session(brand.session()))
            .andExpect(jsonPath("$[0].isNew").value(false))
            .andExpect(jsonPath("$[0].firstPublishedAt").doesNotExist())
            .andExpect(jsonPath("$[0].newUntil").doesNotExist());

        String json = publish(brand, id);
        Instant first = Instant.parse(JsonPath.read(json, "$.firstPublishedAt"));
        assertThat((Boolean) JsonPath.read(json, "$.isNew")).isTrue();
        assertThat(Instant.parse(JsonPath.read(json, "$.newUntil"))).isEqualTo(first.plus(Duration.ofDays(14)));
        assertThat(firstPublished(id)).isEqualTo(first);
    }

    @Test
    void republishingDoesNotMakeAnOldCardNewAgain() throws Exception {
        Brand brand = brand();
        String id = createCard(brand);
        publish(brand, id);
        // Published three weeks ago.
        jdbc.sql("""
                UPDATE products SET first_published_at = now() - interval '21 days',
                                    published_at = now() - interval '21 days' WHERE id = :id
                """).param("id", UUID.fromString(id)).update();
        Instant first = firstPublished(id);

        mvc.perform(post("/api/brand/products/" + id + "/unpublish").with(csrf()).session(brand.session()))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.isNew").value(false));
        assertThat(firstPublished(id)).as("Draft keeps it").isEqualTo(first);

        String json = publish(brand, id);
        assertThat(firstPublished(id)).as("a republish keeps it").isEqualTo(first);
        assertThat((Boolean) JsonPath.read(json, "$.isNew")).isFalse();
        assertThat(Instant.parse(JsonPath.read(json, "$.publishedAt")))
            .as("the feed position moves").isAfter(first.plus(Duration.ofDays(20)));
    }

    @Test
    void bulkRepublishingKeepsTheFirstPublicationToo() throws Exception {
        Brand brand = brand();
        String id = createCard(brand);
        publish(brand, id);
        jdbc.sql("UPDATE products SET first_published_at = now() - interval '40 days' WHERE id = :id")
            .param("id", UUID.fromString(id)).update();
        Instant first = firstPublished(id);
        mvc.perform(post("/api/brand/products/unpublish").with(csrf()).session(brand.session())
                .contentType(MediaType.APPLICATION_JSON).content("{\"ids\":[\"" + id + "\"]}"))
            .andExpect(status().isOk());
        mvc.perform(post("/api/brand/products/publish").with(csrf()).session(brand.session())
                .contentType(MediaType.APPLICATION_JSON).content("{\"ids\":[\"" + id + "\"]}"))
            .andExpect(status().isOk());
        assertThat(firstPublished(id)).isEqualTo(first);
    }

    // ---------- the demo import: a card that comes back ----------

    @Test
    void anImportThatBringsACardBackDoesNotMakeItNew() throws Exception {
        String externalId = UUID.randomUUID().toString();
        UUID id = imported(externalId, true);
        Instant firstImport = firstPublished(id.toString());
        assertThat(firstImport).as("the first import publishes it").isNotNull();

        jdbc.sql("UPDATE products SET first_published_at = now() - interval '25 days' WHERE id = :id")
            .param("id", id).update();
        Instant first = firstPublished(id.toString());

        imported(externalId, false);
        assertThat(statusOf(id)).isEqualTo("draft");
        assertThat(firstPublished(id.toString())).as("gone from the site: kept").isEqualTo(first);

        imported(externalId, true);
        assertThat(statusOf(id)).isEqualTo("published");
        assertThat(firstPublished(id.toString())).as("back on the site: still the first").isEqualTo(first);
        // Alone on the page it is in the 30-day window, but not «Новинка».
        List<Boolean> isNew = JsonPath.read(searchNew(null), "$.items[?(@.id == '" + id + "')].isNew");
        assertThat(isNew).containsExactly(false);
    }

    @Test
    void anImportedCardFirstSeenAsUnavailableIsNotPublishedYet() {
        UUID id = imported(UUID.randomUUID().toString(), false);
        assertThat(firstPublished(id.toString())).isNull();
        imported(externalIdOf(id), true);
        assertThat(firstPublished(id.toString())).isNotNull();
    }

    // ---------- GET /api/search?new=true ----------

    @Test
    void newTrueListsTheLastFourteenDaysNewestFirstWhenTwelveOrMoreAreNew() throws Exception {
        List<UUID> recent = new ArrayList<>();
        for (int i = 0; i < 12; i++) {
            recent.add(importedAged(Duration.ofDays(1).plusMinutes(i)));
        }
        UUID edge = importedAged(Duration.ofDays(14).minusMinutes(30));
        UUID justOver = importedAged(Duration.ofDays(14).plusMinutes(30));
        UUID older = importedAged(Duration.ofDays(20));

        String json = searchNew(null);
        assertThat((Integer) JsonPath.read(json, "$.newWindowDays")).isEqualTo(14);
        List<String> ids = JsonPath.read(json, "$.items[*].id");
        assertThat(ids).hasSize(13).contains(edge.toString())
            .doesNotContain(justOver.toString(), older.toString());
        assertThat(ids.get(0)).as("the newest first publication first").isEqualTo(recent.get(0).toString());
        assertThat(ids.get(12)).isEqualTo(edge.toString());
        List<Boolean> isNew = JsonPath.read(json, "$.items[*].isNew");
        assertThat(isNew).containsOnly(true);
    }

    @Test
    void newTrueWidensToThirtyDaysWhileFewerThanTwelveAreNew() throws Exception {
        UUID fresh = importedAged(Duration.ofDays(2));
        UUID monthOld = importedAged(Duration.ofDays(25));
        UUID tooOld = importedAged(Duration.ofDays(31));

        String json = searchNew(null);
        assertThat((Integer) JsonPath.read(json, "$.newWindowDays")).isEqualTo(30);
        List<String> ids = JsonPath.read(json, "$.items[*].id");
        assertThat(ids).containsExactly(fresh.toString(), monthOld.toString());
        assertThat(tooOld).isNotNull();
        List<Boolean> isNew = JsonPath.read(json, "$.items[*].isNew");
        assertThat(isNew).as("25 days: on the page, but not «Новинка»").containsExactly(true, false);
    }

    @Test
    void newTrueWithNothingNewIsEmpty() throws Exception {
        importedAged(Duration.ofDays(45));
        String json = searchNew(null);
        assertThat((Integer) JsonPath.read(json, "$.totalItems")).isZero();
        assertThat((Integer) JsonPath.read(json, "$.newWindowDays")).isEqualTo(30);
    }

    @Test
    void anotherOrderMayBeChosenAndNewestStaysAPlainSort() throws Exception {
        UUID cheap = importedAged(Duration.ofDays(3), 500);
        UUID dear = importedAged(Duration.ofDays(1), 3000);
        assertThat(newIds("price_asc")).containsExactly(cheap.toString(), dear.toString());
        assertThat(newIds("newest")).containsExactly(dear.toString(), cheap.toString());

        mvc.perform(get("/api/search").param("q", "Річ").param("brand", brandKey))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.newWindowDays").doesNotExist());
    }

    @Test
    void configTellsTheFrontendTheRule() throws Exception {
        mvc.perform(get("/api/config")).andExpect(status().isOk())
            .andExpect(jsonPath("$.newArrivalDays").value(14));
    }

    // ---------- helpers ----------

    record Brand(MockHttpSession session, UUID id) {}

    private String searchNew(String sort) throws Exception {
        var request = get("/api/search").param("new", "true").param("brand", brandKey).param("pageSize", "60");
        if (sort != null) {
            request = request.param("sort", sort);
        }
        return mvc.perform(request).andExpect(status().isOk()).andReturn().getResponse().getContentAsString();
    }

    private List<String> newIds(String sort) throws Exception {
        return JsonPath.read(searchNew(sort), "$.items[*].id");
    }

    private UUID imported(String externalId, boolean available) {
        return imported(externalId, available, 1200);
    }

    private UUID imported(String externalId, boolean available, int price) {
        return products.upsertImported(new ImportedCard(source, sourceBrand, externalId, "Річ " + externalId, price,
            "https://cdn.example.com/" + externalId + ".jpg", "https://shop.example.com/" + externalId, available,
            List.of(new ProductSize("M", true)), List.of(new ProductColor("чорний", null)), null, null,
            ProductCategory.fromKey("dresses").orElseThrow(), ProductGender.UNISEX));
    }

    /** A Published imported card first published {@code age} ago. */
    private UUID importedAged(Duration age) {
        return importedAged(age, 1200);
    }

    private UUID importedAged(Duration age, int price) {
        UUID id = imported(UUID.randomUUID().toString(), true, price);
        jdbc.sql("UPDATE products SET first_published_at = now() - make_interval(secs => :secs) WHERE id = :id")
            .param("secs", (double) age.toSeconds()).param("id", id).update();
        return id;
    }

    private String externalIdOf(UUID id) {
        return jdbc.sql("SELECT external_id FROM products WHERE id = :id").param("id", id)
            .query(String.class).single();
    }

    private String statusOf(UUID id) {
        return jdbc.sql("SELECT status FROM products WHERE id = :id").param("id", id).query(String.class).single();
    }

    private Instant firstPublished(String id) {
        return jdbc.sql("SELECT first_published_at FROM products WHERE id = :id").param("id", UUID.fromString(id))
            .query((rs, n) -> {
                OffsetDateTime at = rs.getObject("first_published_at", OffsetDateTime.class);
                return at == null ? null : at.toInstant();
            })
            .optional().orElse(null);
    }

    private String publish(Brand brand, String id) throws Exception {
        return mvc.perform(post("/api/brand/products/" + id + "/publish").with(csrf()).session(brand.session()))
            .andExpect(status().isOk()).andReturn().getResponse().getContentAsString();
    }

    private String createCard(Brand brand) throws Exception {
        String body = mvc.perform(post("/api/brand/products").with(csrf()).session(brand.session())
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"name\":\"Лляна сукня міді\",\"priceUah\":2400,\"photoImageId\":null,"
                    + "\"photoUrl\":\"https://cdn.example.com/dress.jpg\","
                    + "\"productUrl\":\"https://brand.example.com/dress\"}"))
            .andExpect(status().isCreated())
            .andReturn().getResponse().getContentAsString();
        return JsonPath.read(body, "$.id");
    }

    private Brand brand() throws Exception {
        var result = mvc.perform(post("/api/brand/register").with(csrf())
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"email\":\"brand-" + UUID.randomUUID() + "@example.com\",\"password\":\"secret-123\","
                    + "\"contactName\":\"Olena\",\"name\":\"Test Brand\",\"websiteUrl\":\"https://brand.example.com\"}"))
            .andExpect(status().isCreated())
            .andReturn();
        String brandId = JsonPath.read(result.getResponse().getContentAsString(), "$.brandId");
        Brand brand = new Brand((MockHttpSession) result.getRequest().getSession(false), UUID.fromString(brandId));
        mvc.perform(put("/api/brand/profile").with(csrf()).session(brand.session())
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"name\":\"Nova Brand\",\"logoImageId\":null,\"logoUrl\":null,\"consentGiven\":true}"))
            .andExpect(status().isOk());
        return brand;
    }
}
