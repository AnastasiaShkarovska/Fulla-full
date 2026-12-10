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
import java.util.ArrayList;
import java.util.List;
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

/**
 * {@code POST /api/me/favorites} with the account limit of 120, 220 with FULLA+ (ADR-0012, api.md §2.3) and
 * {@code GET /api/me/favorites}, {@code DELETE /api/me/favorites/{productId}} and the list kept across
 * logout / login and between two browsers (the bug of 02.12.2026). Products are inserted directly: only their IDs matter here.
 */
@SpringBootTest
@AutoConfigureMockMvc
@AutoConfigureEmbeddedDatabase(provider = ZONKY)
class FavoritesTest {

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

    /** ADR-0012: the account limit, and with an active FULLA+ (ADR-0030). */
    static final int ACCOUNT = 120;
    static final int PLUS = 220;

    @Test
    void exactly120FitAndThe121stIsRefusedWithTheLimitInTheMessage() throws Exception {
        MockHttpSession buyer = buyer();
        List<UUID> products = products(ACCOUNT + 1);

        add(buyer, products.subList(0, ACCOUNT))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.productIds.length()").value(ACCOUNT))
            .andExpect(jsonPath("$.skippedIds.length()").value(0));

        add(buyer, List.of(products.get(ACCOUNT)))
            .andExpect(status().isConflict())
            .andExpect(jsonPath("$.error.code").value("FAVORITES_LIMIT_REACHED"))
            .andExpect(jsonPath("$.error.message").value("favourites are full: at most 120 products"));

        assertThat(saved(buyer)).hasSize(ACCOUNT).doesNotContain(products.get(ACCOUNT));
    }

    @Test
    void withFullaPlus220FitAndMeSaysSo() throws Exception {
        MockHttpSession buyer = buyer();
        me(buyer).andExpect(jsonPath("$.favoritesLimit").value(ACCOUNT));
        subscribe(buyer);
        me(buyer).andExpect(jsonPath("$.favoritesLimit").value(PLUS));
        List<UUID> products = products(PLUS + 1);

        add(buyer, products.subList(0, PLUS))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.productIds.length()").value(PLUS));
        add(buyer, List.of(products.get(PLUS)))
            .andExpect(status().isConflict())
            .andExpect(jsonPath("$.error.code").value("FAVORITES_LIMIT_REACHED"))
            .andExpect(jsonPath("$.error.message").value("favourites are full: at most 220 products"));
    }

    @Test
    void afterCancellingNothingIsRemovedAndAddingWaitsUntilBelow120() throws Exception {
        MockHttpSession buyer = buyer();
        subscribe(buyer);
        List<UUID> products = products(151);
        add(buyer, products.subList(0, 150)).andExpect(status().isOk());

        mvc.perform(delete("/api/me/subscription").with(csrf()).session(buyer)).andExpect(status().isOk());
        me(buyer).andExpect(jsonPath("$.favoritesLimit").value(ACCOUNT));

        // All 150 stay; a new one does not fit.
        assertThat(saved(buyer)).hasSize(150);
        add(buyer, List.of(products.get(150)))
            .andExpect(status().isConflict())
            .andExpect(jsonPath("$.error.code").value("FAVORITES_LIMIT_REACHED"));

        // Down to 120: still full; at 119 one fits again.
        for (UUID id : products.subList(0, 30)) {
            remove(buyer, id).andExpect(status().isNoContent());
        }
        add(buyer, List.of(products.get(150))).andExpect(status().isConflict());
        remove(buyer, products.get(30)).andExpect(status().isNoContent());
        add(buyer, List.of(products.get(150)))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.productIds.length()").value(ACCOUNT));
    }

    @Test
    void mergeAddsNewIdsInRequestOrderUntilTheLimitAndReportsTheRest() throws Exception {
        MockHttpSession buyer = buyer();
        List<UUID> products = products(ACCOUNT + 3);
        add(buyer, products.subList(0, ACCOUNT - 2)).andExpect(status().isOk());

        // the guest's list after login: one already saved, three new, one unknown
        UUID unknown = UUID.randomUUID();
        List<UUID> guest = List.of(products.get(0), products.get(ACCOUNT), products.get(ACCOUNT + 1),
            products.get(ACCOUNT + 2), unknown);
        String body = add(buyer, guest)
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.productIds.length()").value(ACCOUNT))
            .andReturn().getResponse().getContentAsString();

        List<String> ids = JsonPath.read(body, "$.productIds");
        List<String> skipped = JsonPath.read(body, "$.skippedIds");
        // the first two new ones fit, in request order, after the older likes
        assertThat(ids.subList(ACCOUNT - 2, ACCOUNT))
            .containsExactly(products.get(ACCOUNT).toString(), products.get(ACCOUNT + 1).toString());
        // only the new one that did not fit; unknown IDs are ignored, not "skipped"
        assertThat(skipped).containsExactly(products.get(ACCOUNT + 2).toString());
    }

    @Test
    void alreadySavedIdsNeverHitTheLimit() throws Exception {
        MockHttpSession buyer = buyer();
        List<UUID> products = products(ACCOUNT);
        add(buyer, products).andExpect(status().isOk());

        // a retry or a second like of a saved product: idempotent, not a 409
        add(buyer, products.subList(0, 3))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.productIds.length()").value(ACCOUNT))
            .andExpect(jsonPath("$.skippedIds.length()").value(0));
    }

    @Test
    void getReturnsTheListOldestLikeFirst() throws Exception {
        MockHttpSession buyer = buyer();
        List<UUID> products = products(3);
        add(buyer, List.of(products.get(2), products.get(0))).andExpect(status().isOk());
        add(buyer, List.of(products.get(1))).andExpect(status().isOk());

        assertThat(saved(buyer)).containsExactly(products.get(2), products.get(0), products.get(1));
    }

    @Test
    void moreThanFiveHundredIdsAreAValidationError() throws Exception {
        List<UUID> ids = IntStream.range(0, 501).mapToObj(i -> UUID.randomUUID()).toList();
        add(buyer(), ids)
            .andExpect(status().isBadRequest())
            .andExpect(jsonPath("$.error.code").value("VALIDATION_FAILED"));
    }

    @Test
    void onlyABuyerSessionMayUseIt() throws Exception {
        mvc.perform(get("/api/me/favorites")).andExpect(status().isUnauthorized());
        mvc.perform(post("/api/me/favorites").with(csrf()).contentType(MediaType.APPLICATION_JSON)
                .content("{\"productIds\":[]}"))
            .andExpect(status().isUnauthorized());

        // a brand session is the wrong account type (ADR-0006)
        MockHttpSession brand = (MockHttpSession) mvc.perform(post("/api/brand/register").with(csrf())
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"contactName\":\"Olena\",\"name\":\"Lileya\",\"websiteUrl\":\"https://lileya.com.ua\",\"email\":\"brand-"
                    + UUID.randomUUID() + "@example.com\",\"password\":\"secret-123\"}"))
            .andExpect(status().isCreated())
            .andReturn().getRequest().getSession(false);
        mvc.perform(get("/api/me/favorites").session(brand))
            .andExpect(status().isForbidden())
            .andExpect(jsonPath("$.error.code").value("FORBIDDEN"));
    }

    @Test
    void deleteRemovesOneProductAndIsIdempotent() throws Exception {
        MockHttpSession buyer = buyer();
        List<UUID> products = products(3);
        add(buyer, products).andExpect(status().isOk());

        remove(buyer, products.get(1)).andExpect(status().isNoContent());
        assertThat(saved(buyer)).containsExactly(products.get(0), products.get(2));

        // again, and a product that was never saved: still 204, nothing changes
        remove(buyer, products.get(1)).andExpect(status().isNoContent());
        remove(buyer, UUID.randomUUID()).andExpect(status().isNoContent());
        assertThat(saved(buyer)).containsExactly(products.get(0), products.get(2));

        // a freed place can be liked again; it goes to the end
        add(buyer, List.of(products.get(1))).andExpect(status().isOk());
        assertThat(saved(buyer)).containsExactly(products.get(0), products.get(2), products.get(1));
    }

    @Test
    void deleteTouchesOnlyTheSessionBuyer() throws Exception {
        MockHttpSession sofia = buyer();
        MockHttpSession maksym = buyer();
        UUID product = products(1).get(0);
        add(sofia, List.of(product)).andExpect(status().isOk());
        add(maksym, List.of(product)).andExpect(status().isOk());

        remove(maksym, product).andExpect(status().isNoContent());

        assertThat(saved(sofia)).containsExactly(product);
        assertThat(saved(maksym)).isEmpty();
    }

    @Test
    void deleteNeedsABuyerSessionCsrfAndAUuid() throws Exception {
        UUID product = UUID.randomUUID();
        mvc.perform(delete("/api/me/favorites/" + product).with(csrf()))
            .andExpect(status().isUnauthorized());
        mvc.perform(delete("/api/me/favorites/" + product).session(buyer()))
            .andExpect(status().isForbidden())
            .andExpect(jsonPath("$.error.code").value("FORBIDDEN"));
        mvc.perform(delete("/api/me/favorites/not-a-uuid").with(csrf()).session(buyer()))
            .andExpect(status().isBadRequest())
            .andExpect(jsonPath("$.error.code").value("VALIDATION_FAILED"));
    }

    @Test
    void likeLogoutLoginTheLikeIsStillThere() throws Exception {
        String login = "buyer-" + UUID.randomUUID() + "@example.com";
        MockHttpSession first = buyer(login);
        List<UUID> products = products(2);
        add(first, products).andExpect(status().isOk());
        remove(first, products.get(0)).andExpect(status().isNoContent());
        mvc.perform(post("/api/buyer/logout").with(csrf()).session(first)).andExpect(status().is2xxSuccessful());

        MockHttpSession again = login(login);
        assertThat(saved(again)).containsExactly(products.get(1));
    }

    @Test
    void twoBrowsersSeeTheSameList() throws Exception {
        String login = "buyer-" + UUID.randomUUID() + "@example.com";
        MockHttpSession laptop = buyer(login);
        MockHttpSession phone = login(login);
        List<UUID> products = products(3);

        add(laptop, products.subList(0, 2)).andExpect(status().isOk());
        add(phone, List.of(products.get(2))).andExpect(status().isOk());
        remove(phone, products.get(0)).andExpect(status().isNoContent());

        assertThat(saved(laptop)).containsExactly(products.get(1), products.get(2));
        assertThat(saved(phone)).containsExactly(products.get(1), products.get(2));
    }

    @Test
    void guestLikesMergeWithTheServerListWithoutDuplicatesUpTo120() throws Exception {
        MockHttpSession buyer = buyer();
        List<UUID> products = products(ACCOUNT + 5);
        add(buyer, products.subList(0, ACCOUNT - 10)).andExpect(status().isOk());

        // the guest liked 5 already saved and 15 new ones in another browser, then logged in
        List<UUID> guest = new ArrayList<>(products.subList(ACCOUNT - 15, ACCOUNT - 10));
        guest.addAll(products.subList(ACCOUNT - 10, ACCOUNT + 5));
        String body = add(buyer, guest)
            .andExpect(status().isOk())
            .andReturn().getResponse().getContentAsString();

        List<String> skipped = JsonPath.read(body, "$.skippedIds");
        assertThat(skipped).hasSize(5);
        assertThat(saved(buyer)).hasSize(ACCOUNT).doesNotHaveDuplicates()
            .containsAll(products.subList(0, ACCOUNT));
    }

    // ---------- helpers ----------

    private ResultActions add(MockHttpSession buyer, List<UUID> ids) throws Exception {
        String json = ids.stream().map(id -> "\"" + id + "\"").collect(Collectors.joining(","));
        return mvc.perform(post("/api/me/favorites").with(csrf()).session(buyer)
            .contentType(MediaType.APPLICATION_JSON).content("{\"productIds\":[" + json + "]}"));
    }

    private ResultActions me(MockHttpSession buyer) throws Exception {
        return mvc.perform(get("/api/buyer/me").session(buyer)).andExpect(status().isOk());
    }

    private void subscribe(MockHttpSession buyer) throws Exception {
        mvc.perform(post("/api/me/subscription").with(csrf()).session(buyer)).andExpect(status().is2xxSuccessful());
    }

    private ResultActions remove(MockHttpSession buyer, UUID productId) throws Exception {
        return mvc.perform(delete("/api/me/favorites/" + productId).with(csrf()).session(buyer));
    }

    private List<UUID> saved(MockHttpSession buyer) throws Exception {
        String body = mvc.perform(get("/api/me/favorites").session(buyer))
            .andExpect(status().isOk()).andReturn().getResponse().getContentAsString();
        List<String> ids = JsonPath.read(body, "$.productIds");
        return ids.stream().map(UUID::fromString).toList();
    }

    private List<UUID> products(int count) {
        List<UUID> ids = new ArrayList<>();
        for (int i = 0; i < count; i++) {
            ids.add(jdbc.sql("""
                    INSERT INTO products (brand_id, name, price_uah, photo_url, product_url, status)
                    VALUES (:brand, 'Сукня', 1000, 'https://cdn.example.com/a.jpg', 'https://shop.example.com/a', 'draft')
                    RETURNING id
                    """).param("brand", brandId).query(UUID.class).single());
        }
        return ids;
    }

    private MockHttpSession buyer() throws Exception {
        return buyer("buyer-" + UUID.randomUUID() + "@example.com");
    }

    private MockHttpSession buyer(String login) throws Exception {
        return (MockHttpSession) mvc.perform(post("/api/buyer/register").with(csrf())
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"name\":\"Софія\",\"login\":\"" + login + "\",\"password\":\"secret-123\"}"))
            .andExpect(status().isCreated())
            .andReturn().getRequest().getSession(false);
    }

    /** A new browser: a fresh session logged in to the same account. */
    private MockHttpSession login(String login) throws Exception {
        return (MockHttpSession) mvc.perform(post("/api/buyer/login").with(csrf())
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"name\":\"Софія\",\"login\":\"" + login + "\",\"password\":\"secret-123\"}"))
            .andExpect(status().isOk())
            .andReturn().getRequest().getSession(false);
    }
}
