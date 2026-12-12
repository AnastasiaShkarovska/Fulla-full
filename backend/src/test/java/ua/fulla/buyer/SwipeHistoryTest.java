package ua.fulla.buyer;

import static io.zonky.test.db.AutoConfigureEmbeddedDatabase.DatabaseProvider.ZONKY;
import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.csrf;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete;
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
import java.util.stream.Collectors;
import java.util.stream.IntStream;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.http.MediaType;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.mock.web.MockHttpSession;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.ResultActions;

/** {@code /api/me/swipes} (ADR-0031 п. 3): a buyer's swipes stay out of the feed for 14 days. */
@SpringBootTest
@AutoConfigureMockMvc
@AutoConfigureEmbeddedDatabase(provider = ZONKY)
class SwipeHistoryTest {

    @Autowired
    MockMvc mvc;

    @Autowired
    JdbcClient jdbc;

    UUID brandId;

    @BeforeEach
    void brand() {
        brandId = jdbc.sql("INSERT INTO brand_accounts (email, password_hash) VALUES (:email, 'x') RETURNING id")
            .param("email", "brand-" + UUID.randomUUID() + "@example.com").query(UUID.class).single();
        jdbc.sql("INSERT INTO brand_profiles (brand_id, name) VALUES (:id, 'Lileya')").param("id", brandId).update();
    }

    @Test
    void swipesComeBackWithTheirTimesAndTheFieldsOfTheContract() throws Exception {
        MockHttpSession buyer = buyer();
        UUID a = product();
        Instant at = Instant.now().minus(2, ChronoUnit.DAYS).truncatedTo(ChronoUnit.SECONDS);
        add(buyer, Map.of(a, at.toString()))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.items[0].productId").value(a.toString()))
            .andExpect(jsonPath("$.items[0].swipedAt").isString());
        assertThat(saved(buyer)).containsEntry(a, at);
    }

    @Test
    void olderThan14DaysIsDroppedAndAFutureTimeIsNow() throws Exception {
        MockHttpSession buyer = buyer();
        UUID old = product();
        UUID future = product();
        add(buyer, Map.of(old, Instant.now().minus(15, ChronoUnit.DAYS).toString(),
            future, Instant.now().plus(3, ChronoUnit.DAYS).toString())).andExpect(status().isOk());
        Map<UUID, Instant> saved = saved(buyer);
        assertThat(saved).doesNotContainKey(old).containsKey(future);
        assertThat(saved.get(future)).isBeforeOrEqualTo(Instant.now());
    }

    @Test
    void aSwipeOlderThan14DaysLeavesTheListAndIsDeletedOnTheNextWrite() throws Exception {
        MockHttpSession buyer = buyer();
        UUID a = product();
        add(buyer, Map.of(a, Instant.now().toString())).andExpect(status().isOk());
        jdbc.sql("UPDATE buyer_swipes SET swiped_at = now() - interval '14 days 1 minute' WHERE product_id = :p")
            .param("p", a).update();
        assertThat(saved(buyer)).doesNotContainKey(a);
        add(buyer, Map.of(product(), Instant.now().toString())).andExpect(status().isOk());
        assertThat(jdbc.sql("SELECT count(*) FROM buyer_swipes WHERE product_id = :p").param("p", a)
            .query(Integer.class).single()).isZero();
    }

    @Test
    void aRetryOrASecondDeviceKeepsTheLaterTimeAndUnknownProductsAreIgnored() throws Exception {
        MockHttpSession buyer = buyer();
        UUID a = product();
        Instant early = Instant.now().minus(3, ChronoUnit.DAYS).truncatedTo(ChronoUnit.SECONDS);
        Instant late = Instant.now().minus(1, ChronoUnit.DAYS).truncatedTo(ChronoUnit.SECONDS);
        add(buyer, Map.of(a, late.toString())).andExpect(status().isOk());
        add(buyer, Map.of(a, early.toString(), UUID.randomUUID(), late.toString())).andExpect(status().isOk());
        assertThat(saved(buyer)).hasSize(1).containsEntry(a, late);
    }

    @Test
    void undoForgetsOneSwipeAndOtherBuyersAreNotSeen() throws Exception {
        MockHttpSession sofia = buyer();
        MockHttpSession maksym = buyer();
        UUID a = product();
        add(sofia, Map.of(a, Instant.now().toString())).andExpect(status().isOk());
        assertThat(saved(maksym)).isEmpty();
        mvc.perform(delete("/api/me/swipes/" + a).with(csrf()).session(sofia)).andExpect(status().isNoContent());
        mvc.perform(delete("/api/me/swipes/" + a).with(csrf()).session(sofia)).andExpect(status().isNoContent());
        assertThat(saved(sofia)).isEmpty();
    }

    @Test
    void anonymousIs401AndMoreThan500Is400() throws Exception {
        mvc.perform(get("/api/me/swipes")).andExpect(status().isUnauthorized());
        String many = IntStream.range(0, 501)
            .mapToObj(i -> "{\"productId\":\"" + UUID.randomUUID() + "\"}")
            .collect(Collectors.joining(","));
        mvc.perform(post("/api/me/swipes").with(csrf()).session(buyer())
                .contentType(MediaType.APPLICATION_JSON).content("{\"items\":[" + many + "]}"))
            .andExpect(status().isBadRequest())
            .andExpect(jsonPath("$.error.code").value("VALIDATION_FAILED"));
    }

    // ---------- helpers ----------

    private ResultActions add(MockHttpSession buyer, Map<UUID, String> items) throws Exception {
        String json = items.entrySet().stream()
            .map(e -> "{\"productId\":\"" + e.getKey() + "\",\"swipedAt\":\"" + e.getValue() + "\"}")
            .collect(Collectors.joining(","));
        return mvc.perform(post("/api/me/swipes").with(csrf()).session(buyer)
            .contentType(MediaType.APPLICATION_JSON).content("{\"items\":[" + json + "]}"));
    }

    private Map<UUID, Instant> saved(MockHttpSession buyer) throws Exception {
        String body = mvc.perform(get("/api/me/swipes").session(buyer))
            .andExpect(status().isOk()).andReturn().getResponse().getContentAsString();
        List<Map<String, String>> items = JsonPath.read(body, "$.items");
        return items.stream().collect(Collectors.toMap(
            item -> UUID.fromString(item.get("productId")),
            item -> Instant.parse(item.get("swipedAt"))));
    }

    private UUID product() {
        return jdbc.sql("""
                INSERT INTO products (brand_id, name, price_uah, photo_url, product_url, status)
                VALUES (:brand, 'Сукня', 1000, 'https://cdn.example.com/a.jpg', 'https://shop.example.com/a', 'draft')
                RETURNING id
                """).param("brand", brandId).query(UUID.class).single();
    }

    private MockHttpSession buyer() throws Exception {
        return (MockHttpSession) mvc.perform(post("/api/buyer/register").with(csrf())
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"name\":\"Софія\",\"login\":\"buyer-" + UUID.randomUUID()
                    + "@example.com\",\"password\":\"secret-123\"}"))
            .andExpect(status().isCreated())
            .andReturn().getRequest().getSession(false);
    }
}
