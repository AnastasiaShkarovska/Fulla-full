package ua.fulla.feed;

import static io.zonky.test.db.AutoConfigureEmbeddedDatabase.DatabaseProvider.ZONKY;
import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.csrf;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.jayway.jsonpath.JsonPath;
import io.zonky.test.db.AutoConfigureEmbeddedDatabase;
import java.time.Instant;
import java.time.temporal.ChronoUnit;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import java.util.concurrent.ThreadLocalRandom;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.http.MediaType;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.ResultActions;

/**
 * Brand popularity: POST /api/brands/clicks and clicks30d / firstSeenAt of GET /api/brands.
 * The database is shared with other tests, so every brand has a random suffix; every test
 * clicks from its own IP address, so the per-IP limit (5 here) of one test never hits another.
 */
@SpringBootTest(properties = "fulla.brands.max-clicks-per-minute=5")
@AutoConfigureMockMvc
@AutoConfigureEmbeddedDatabase(provider = ZONKY)
class BrandClickTest {

    @Autowired
    MockMvc mvc;

    @Autowired
    JdbcClient jdbc;

    @Test
    void everyClickIsCountedForTodayAndShownAsClicks30d() throws Exception {
        String name = importedBrand("Kachorovska");
        String ip = ip();

        click(name, ip).andExpect(status().isNoContent());
        click(name, ip).andExpect(status().isNoContent());
        // Another spelling of the same brand is the same key.
        click("  " + name.toUpperCase() + " ", ip).andExpect(status().isNoContent());

        assertThat(jdbc.sql("SELECT clicks FROM brand_clicks WHERE brand_key = :k AND day = (now() AT TIME ZONE 'UTC')::date")
            .param("k", key(name)).query(Integer.class).single()).isEqualTo(3);
        assertThat(entry(name)).containsEntry("clicks30d", 3);
    }

    @Test
    void repeatedClicksAreCountedByTheServerTheBrowserDropsThem() throws Exception {
        // The server keeps nothing about the buyer (NFR-19), so it can't tell a repeated click:
        // one click per brand and day per tab session is the client's rule (brandClicks.ts).
        // A session cookie changes nothing here.
        String name = importedBrand("Session");
        String ip = ip();
        click(name, ip).andExpect(status().isNoContent());
        click(name, ip).andExpect(status().isNoContent());
        assertThat(entry(name)).containsEntry("clicks30d", 2);
    }

    @Test
    void clicks30dCountsTheLast30DaysOnly() throws Exception {
        String name = importedBrand("Window");
        String key = key(name);
        days(key, 0, 1);
        days(key, 29, 10);   // the oldest day of the window
        days(key, 30, 100);  // just outside
        days(key, 400, 1000);

        assertThat(entry(name)).containsEntry("clicks30d", 11);
    }

    @Test
    void brandWithoutClicksHasZero() throws Exception {
        assertThat(entry(importedBrand("Quiet"))).containsEntry("clicks30d", 0);
    }

    @Test
    void firstSeenAtIsTheFirstImportOfTheBrand() throws Exception {
        String name = importedBrand("FirstSeen");
        Instant created = jdbc.sql("SELECT created_at FROM source_brands WHERE name = :n")
            .param("n", name).query(Instant.class).single();

        Object firstSeenAt = entry(name).get("firstSeenAt");
        assertThat(Instant.parse((String) firstSeenAt).truncatedTo(ChronoUnit.MILLIS))
            .isEqualTo(created.truncatedTo(ChronoUnit.MILLIS));
    }

    @Test
    void ownersOfOneBrandKeyShowTheEarliestFirstSeenAt() throws Exception {
        String name = importedBrand("Twice");
        jdbc.sql("UPDATE source_brands SET created_at = '2026-01-05T10:00:00Z' WHERE name = :n").param("n", name).update();
        String other = name.toUpperCase();
        importedCard(source(), other);

        assertThat(JsonPath.<List<Map<String, Object>>>read(json(), "$[?(@.key == '" + key(name) + "')]"))
            .singleElement().satisfies(e -> assertThat(e.get("firstSeenAt")).isEqualTo("2026-01-05T10:00:00Z"));
    }

    @Test
    void unknownBrandIs404AndNothingIsStored() throws Exception {
        String key = "no such brand " + UUID.randomUUID();
        click(key, ip())
            .andExpect(status().isNotFound())
            .andExpect(jsonPath("$.error.code").value("NOT_FOUND"));
        assertThat(jdbc.sql("SELECT count(*) FROM brand_clicks WHERE brand_key = :k").param("k", key)
            .query(Integer.class).single()).isZero();
    }

    @Test
    void blankOrTooLongKeyIs400() throws Exception {
        click(" ", ip()).andExpect(status().isBadRequest())
            .andExpect(jsonPath("$.error.code").value("VALIDATION_FAILED"));
        click("x".repeat(101), ip()).andExpect(status().isBadRequest())
            .andExpect(jsonPath("$.error.code").value("VALIDATION_FAILED"));
    }

    @Test
    void withoutCsrfTokenIs403() throws Exception {
        mvc.perform(post("/api/brands/clicks").contentType(MediaType.APPLICATION_JSON)
                .content("{\"key\":\"x\"}"))
            .andExpect(status().isForbidden())
            .andExpect(jsonPath("$.error.code").value("FORBIDDEN"));
    }

    @Test
    void moreThanTheLimitPerMinuteFromOneAddressIs429() throws Exception {
        String name = importedBrand("Limit");
        String ip = ip();
        for (int i = 0; i < 5; i++) {
            click(name, ip).andExpect(status().isNoContent());
        }
        click(name, ip)
            .andExpect(status().isTooManyRequests())
            .andExpect(jsonPath("$.error.code").value("TOO_MANY_REQUESTS"));
        // Another address is not limited.
        click(name, ip()).andExpect(status().isNoContent());
        assertThat(entry(name)).containsEntry("clicks30d", 6);
    }

    // ---------- helpers ----------

    private ResultActions click(String key, String ip) throws Exception {
        return mvc.perform(post("/api/brands/clicks").with(csrf())
            .with(request -> {
                request.setRemoteAddr(ip);
                return request;
            })
            .contentType(MediaType.APPLICATION_JSON)
            .content("{\"key\":\"" + key + "\"}"));
    }

    private static String ip() {
        ThreadLocalRandom r = ThreadLocalRandom.current();
        return "10." + r.nextInt(256) + "." + r.nextInt(256) + "." + r.nextInt(1, 255);
    }

    private static String key(String name) {
        return BrandKey.of(name);
    }

    private void days(String key, int daysAgo, int clicks) {
        jdbc.sql("""
                INSERT INTO brand_clicks (brand_key, day, clicks)
                VALUES (:k, (now() AT TIME ZONE 'UTC')::date - :ago, :c)
                """)
            .param("k", key).param("ago", daysAgo).param("c", clicks).update();
    }

    private String json() throws Exception {
        return mvc.perform(get("/api/brands")).andExpect(status().isOk())
            .andReturn().getResponse().getContentAsString();
    }

    private Map<String, Object> entry(String name) throws Exception {
        List<Map<String, Object>> found = JsonPath.read(json(), "$[?(@.key == '" + key(name) + "')]");
        assertThat(found).as("brand %s in /api/brands", name).hasSize(1);
        return found.get(0);
    }

    /** A demo-import brand with one Published card. */
    private String importedBrand(String name) {
        String unique = name + " " + UUID.randomUUID().toString().substring(0, 8);
        importedCard(source(), unique);
        return unique;
    }

    private UUID source() {
        String code = "t-" + UUID.randomUUID().toString().substring(0, 8);
        return jdbc.sql("INSERT INTO catalog_sources (code, base_url) VALUES (:code, :baseUrl) RETURNING id")
            .param("code", code).param("baseUrl", "https://" + code + ".example.com")
            .query(UUID.class).single();
    }

    private void importedCard(UUID sourceId, String brandName) {
        UUID sourceBrand = jdbc.sql("INSERT INTO source_brands (source_id, name) VALUES (:s, :name) RETURNING id")
            .param("s", sourceId).param("name", brandName).query(UUID.class).single();
        jdbc.sql("""
                INSERT INTO products (name, price_uah, photo_url, product_url, status, published_at,
                                      source_id, source_brand_id, external_id, last_synced_at)
                VALUES ('Сукня', 1000, 'https://cdn.example.com/a.jpg', 'https://shop.example.com/a',
                        'published', now(), :s, :b, :e, now())
                """)
            .param("s", sourceId).param("b", sourceBrand).param("e", UUID.randomUUID().toString())
            .update();
    }
}
