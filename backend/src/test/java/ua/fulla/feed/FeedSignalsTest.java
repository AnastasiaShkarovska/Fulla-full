package ua.fulla.feed;

import static io.zonky.test.db.AutoConfigureEmbeddedDatabase.DatabaseProvider.ZONKY;
import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.csrf;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import io.zonky.test.db.AutoConfigureEmbeddedDatabase;
import java.util.List;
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
 * GET /api/feed/signals and POST /api/feed/likes (ADR-0031): the JSON fields of the contract,
 * anonymous likes per product and hour, the 24-hour window. The weather is off in tests
 * (fulla.weather.enabled=false), so only the season counts.
 */
@SpringBootTest(properties = "fulla.feed.max-likes-per-minute=5")
@AutoConfigureMockMvc
@AutoConfigureEmbeddedDatabase(provider = ZONKY)
class FeedSignalsTest {

    @Autowired
    MockMvc mvc;

    @Autowired
    JdbcClient jdbc;

    @Autowired
    ProductLikeRepository likes;

    @Test
    void signalsHaveTheSeasonalProfileFieldsAndNoCoordinates() throws Exception {
        String body = mvc.perform(get("/api/feed/signals").param("place", "city:lviv"))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.season").isString())
            .andExpect(jsonPath("$.weather").doesNotExist())
            .andExpect(jsonPath("$.rain").value(false))
            .andExpect(jsonPath("$.popular").isArray())
            .andReturn().getResponse().getContentAsString();
        assertThat(body).doesNotContain("latitude", "longitude", "temperature");
    }

    @Test
    void likesAreCountedPerProductAnonymouslyAndUnpublishedIs404() throws Exception {
        UUID card = card("published");
        String ip = ip();
        like(card, ip).andExpect(status().isNoContent());
        like(card, ip).andExpect(status().isNoContent());
        assertThat(jdbc.sql("SELECT sum(likes) FROM product_likes WHERE product_id = :p")
            .param("p", card).query(Integer.class).single()).isEqualTo(2);
        // Nothing but the product, the hour and the count.
        assertThat(jdbc.sql("""
                SELECT count(*) FROM information_schema.columns WHERE table_name = 'product_likes'
                """).query(Integer.class).single()).isEqualTo(3);

        like(card("draft"), ip).andExpect(status().isNotFound())
            .andExpect(jsonPath("$.error.code").value("NOT_FOUND"));
        like(UUID.randomUUID(), ip).andExpect(status().isNotFound());
    }

    @Test
    void popularCountsOnlyTheLast24Hours() {
        UUID recent = card("published");
        UUID old = card("published");
        hourAgo(recent, 1, 3);
        hourAgo(recent, 23, 2);
        hourAgo(old, 25, 50);

        List<ProductLikeRepository.Popular> popular = likes.popular(24, 500);
        assertThat(popular).contains(new ProductLikeRepository.Popular(recent, 5));
        assertThat(popular).extracting(ProductLikeRepository.Popular::productId).doesNotContain(old);
    }

    @Test
    void likeWithoutCsrfIs403AndOverTheLimitIs429() throws Exception {
        UUID card = card("published");
        mvc.perform(post("/api/feed/likes").contentType(MediaType.APPLICATION_JSON)
                .content("{\"productId\":\"" + card + "\"}"))
            .andExpect(status().isForbidden());
        String ip = ip();
        for (int i = 0; i < 5; i++) {
            like(card, ip).andExpect(status().isNoContent());
        }
        like(card, ip).andExpect(status().isTooManyRequests())
            .andExpect(jsonPath("$.error.code").value("TOO_MANY_REQUESTS"));
    }

    @Test
    void likeWithoutProductIdIs400() throws Exception {
        mvc.perform(post("/api/feed/likes").with(csrf()).contentType(MediaType.APPLICATION_JSON).content("{}"))
            .andExpect(status().isBadRequest())
            .andExpect(jsonPath("$.error.code").value("VALIDATION_FAILED"));
    }

    // ---------- helpers ----------

    private ResultActions like(UUID productId, String ip) throws Exception {
        return mvc.perform(post("/api/feed/likes").with(csrf())
            .with(request -> {
                request.setRemoteAddr(ip);
                return request;
            })
            .contentType(MediaType.APPLICATION_JSON)
            .content("{\"productId\":\"" + productId + "\"}"));
    }

    private void hourAgo(UUID productId, int hours, int count) {
        jdbc.sql("""
                INSERT INTO product_likes (product_id, hour, likes)
                VALUES (:p, date_trunc('hour', now()) - make_interval(hours => :h), :c)
                """)
            .param("p", productId).param("h", hours).param("c", count).update();
    }

    private static String ip() {
        ThreadLocalRandom r = ThreadLocalRandom.current();
        return "10." + r.nextInt(256) + "." + r.nextInt(256) + "." + r.nextInt(1, 255);
    }

    private UUID card(String status) {
        UUID brand = jdbc.sql("INSERT INTO brand_accounts (email, password_hash) VALUES (:e, 'x') RETURNING id")
            .param("e", "brand-" + UUID.randomUUID() + "@example.com").query(UUID.class).single();
        jdbc.sql("INSERT INTO brand_profiles (brand_id, name) VALUES (:id, 'Lileya')").param("id", brand).update();
        return jdbc.sql("""
                INSERT INTO products (brand_id, name, price_uah, photo_url, product_url, status, published_at)
                VALUES (:b, 'Сукня', 1000, 'https://cdn.example.com/a.jpg', 'https://shop.example.com/a', :s,
                        CASE WHEN :s = 'published' THEN now() END)
                RETURNING id
                """)
            .param("b", brand).param("s", status).query(UUID.class).single();
    }
}
