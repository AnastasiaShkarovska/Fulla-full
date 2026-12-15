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
import java.util.ArrayList;
import java.util.List;
import java.util.UUID;
import java.util.concurrent.ThreadLocalRandom;
import java.util.stream.Collectors;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.http.MediaType;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.mock.web.MockHttpSession;
import org.springframework.test.web.servlet.MockMvc;

/** {@code GET / POST /api/recommendations} («Для тебе»): the rows for a buyer and for a guest. */
@SpringBootTest
@AutoConfigureMockMvc
@AutoConfigureEmbeddedDatabase(provider = ZONKY)
class RecommendationsEndpointTest {

    @Autowired
    MockMvc mvc;

    @Autowired
    JdbcClient jdbc;

    /** Each test's own brand, so other tests' cards never come first in a LIKED row. */
    String brandName;
    UUID brandId;

    @BeforeEach
    void brand() {
        brandName = "Rec" + UUID.randomUUID().toString().substring(0, 8);
        brandId = brand(brandName);
    }

    @Test
    void aGuestSendsItsLikesAndGetsARowWithTheFieldsOfTheContract() throws Exception {
        UUID liked1 = product("Сукня міді", "dresses", "чорний", "women", "published");
        UUID liked2 = product("Сукня сатин", "dresses", "чорний", "women", "published");
        UUID skipped = product("Сукня пропущена", "dresses", "чорний", "women", "published");
        UUID draft = product("Сукня чернетка", "dresses", "чорний", "women", "draft");
        List<UUID> others = new ArrayList<>();
        for (int i = 0; i < 4; i++) {
            others.add(product("Сукня " + i, "dresses", "чорний", "women", "published"));
            product(brand("RecOther" + UUID.randomUUID().toString().substring(0, 6)), "Сукня інша " + i, "dresses",
                "чорний", "women", "published");
        }

        String json = mvc.perform(post("/api/recommendations").with(csrf())
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"likedIds\":[\"" + liked1 + "\",\"" + liked2 + "\"],\"skippedIds\":[\"" + skipped
                    + "\"]}"))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.rows[0].kind").value("LIKED"))
            .andExpect(jsonPath("$.rows[0].title").value("Бо тобі сподобались «Сукня сатин»"))
            .andExpect(jsonPath("$.rows[0].subtitle").value(brandName + " · схожий крій і колір"))
            .andExpect(jsonPath("$.rows[0].sourceProduct.id").value(liked2.toString()))
            .andExpect(jsonPath("$.rows[0].brandName").value(brandName))
            .andExpect(jsonPath("$.rows[0].filters.category").value("dresses"))
            .andExpect(jsonPath("$.rows[0].filters.color").value("black"))
            .andExpect(jsonPath("$.rows[0].items[0].id").isString())
            .andExpect(jsonPath("$.rows[0].items[0].brandName").isString())
            .andExpect(jsonPath("$.rows[0].items[0].priceUah").isNumber())
            .andReturn().getResponse().getContentAsString();

        List<String> items = JsonPath.read(json, "$.rows[0].items[*].id");
        assertThat(items).hasSizeBetween(5, 10)
            .doesNotContain(liked1.toString(), liked2.toString(), skipped.toString(), draft.toString());
        // The liked brand first, at most two of it.
        assertThat(items.subList(0, 2)).allMatch(id -> others.stream().map(UUID::toString).toList().contains(id));
        List<String> ofBrand = items.stream().filter(id -> others.stream().anyMatch(o -> o.toString().equals(id)))
            .toList();
        assertThat(ofBrand).hasSize(2);

        // UA / EN: the English site sends Accept-Language: en and gets the row titles in English.
        mvc.perform(post("/api/recommendations").with(csrf()).header("Accept-Language", "en")
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"likedIds\":[\"" + liked1 + "\",\"" + liked2 + "\"]}"))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.rows[0].title").value("Because you liked «Сукня сатин»"))
            .andExpect(jsonPath("$.rows[0].subtitle").value(brandName + " · a similar cut and colour"));
    }

    @Test
    void aGuestWithoutLikesGetsNoRowsAndTooManyLikesAre400() throws Exception {
        mvc.perform(get("/api/recommendations")).andExpect(status().isOk())
            .andExpect(jsonPath("$.rows").isEmpty());
        mvc.perform(post("/api/recommendations").with(csrf()).contentType(MediaType.APPLICATION_JSON)
                .content("{\"likedIds\":[]}"))
            .andExpect(status().isOk()).andExpect(jsonPath("$.rows").isEmpty());
        String ids = java.util.stream.IntStream.range(0, 51).mapToObj(i -> "\"" + UUID.randomUUID() + "\"")
            .collect(Collectors.joining(","));
        mvc.perform(post("/api/recommendations").with(csrf()).contentType(MediaType.APPLICATION_JSON)
                .content("{\"likedIds\":[" + ids + "]}"))
            .andExpect(status().isBadRequest())
            .andExpect(jsonPath("$.error.code").value("VALIDATION_FAILED"));
        mvc.perform(get("/api/recommendations").param("gender", "kids"))
            .andExpect(status().isBadRequest());
    }

    @Test
    void aBuyerGetsLikesPurchasesAndBrandFromTheAccountAndNeverItsOwnOrSwipedCards() throws Exception {
        String email = "rec-" + UUID.randomUUID() + "@example.com";
        MockHttpSession buyer = register(email);
        UUID buyerId = jdbc.sql("SELECT id FROM buyer_accounts WHERE email = :e").param("e", email)
            .query(UUID.class).single();
        List<UUID> liked = new ArrayList<>();
        liked.add(product("Топ білий", "tops", "білий", "women", "published"));
        liked.add(product("Топ чорний", "tops", "чорний", "women", "published"));
        liked.add(product("Топ сірий", "tops", "сірий", "women", "published"));
        mvc.perform(post("/api/me/favorites").session(buyer).with(csrf()).contentType(MediaType.APPLICATION_JSON)
                .content("{\"productIds\":[" + liked.stream().map(id -> "\"" + id + "\"")
                    .collect(Collectors.joining(",")) + "]}"))
            .andExpect(status().isOk());
        List<UUID> tops = new ArrayList<>();
        for (int i = 0; i < 8; i++) {
            tops.add(product("Топ новий " + i, "tops", "чорний", "women", "published"));
            product(brand("RecOther" + UUID.randomUUID().toString().substring(0, 6)), "Топ інший " + i, "tops",
                "чорний", "women", "published");
        }
        // New things of the liked brand for its BRAND row.
        for (int i = 0; i < 6; i++) {
            product("Шопер " + i, "other", "чорний", "women", "published");
        }
        UUID swiped = tops.getFirst();
        jdbc.sql("INSERT INTO buyer_swipes (buyer_id, product_id, swiped_at) VALUES (:b, :p, now())")
            .param("b", buyerId).param("p", swiped).update();
        // A purchase: a skirt; its row is what goes with it (tops, shirts…) from other brands too.
        UUID skirt = product("Спідниця", "skirts", "чорний", "women", "published");
        order(buyerId, skirt, "paid", "new");
        UUID cancelled = product("Штани скасовані", "trousers", "чорний", "women", "published");
        order(buyerId, cancelled, "paid", "cancelled");
        for (int i = 0; i < 6; i++) {
            UUID other = brand("RecOther" + UUID.randomUUID().toString().substring(0, 6));
            product(other, "Сорочка " + i, "shirts", "білий", "women", "published");
        }

        String json = mvc.perform(get("/api/recommendations").session(buyer))
            .andExpect(status().isOk())
            .andReturn().getResponse().getContentAsString();

        List<String> kinds = JsonPath.read(json, "$.rows[*].kind");
        assertThat(kinds).contains("LIKED", "BOUGHT", "BRAND").hasSizeLessThanOrEqualTo(4);
        List<String> all = JsonPath.read(json, "$.rows[*].items[*].id");
        assertThat(all).doesNotHaveDuplicates()
            .doesNotContain(swiped.toString(), skirt.toString())
            .doesNotContainAnyElementsOf(liked.stream().map(UUID::toString).toList());
        // The cancelled order is newer, but a cancelled thing is not bought: the row is about the skirt.
        int bought = kinds.indexOf("BOUGHT");
        assertThat((String) JsonPath.read(json, "$.rows[" + bought + "].sourceProduct.id")).isEqualTo(skirt.toString());
        assertThat((String) JsonPath.read(json, "$.rows[" + bought + "].title")).isEqualTo("Бо ти купила «Спідниця»");
        int brand = kinds.indexOf("BRAND");
        assertThat((String) JsonPath.read(json, "$.rows[" + brand + "].title"))
            .isEqualTo("Ти часто лайкаєш " + brandName);
        assertThat((String) JsonPath.read(json, "$.rows[" + brand + "].filters.brand")).isEqualTo(BrandKey.of(brandName));
    }

    @Test
    void menGetMenAndUnisexNeverWomen() throws Exception {
        UUID a = product("Сорочка 1", "shirts", "білий", "men", "published");
        UUID b = product("Сорочка 2", "shirts", "білий", "men", "published");
        List<UUID> women = new ArrayList<>();
        for (int i = 0; i < 6; i++) {
            UUID other = brand("RecOther" + UUID.randomUUID().toString().substring(0, 6));
            product(other, "Сорочка ч" + i, "shirts", "білий", i % 2 == 0 ? "men" : "unisex", "published");
            women.add(product(other, "Сорочка ж" + i, "shirts", "білий", "women", "published"));
        }

        String json = mvc.perform(post("/api/recommendations").with(csrf()).contentType(MediaType.APPLICATION_JSON)
                .content("{\"likedIds\":[\"" + a + "\",\"" + b + "\"]}"))
            .andExpect(status().isOk())
            .andReturn().getResponse().getContentAsString();

        List<String> genders = JsonPath.read(json, "$.rows[0].items[*].gender");
        assertThat(genders).isNotEmpty().allMatch(g -> g.equals("MEN") || g.equals("UNISEX"));
        List<String> items = JsonPath.read(json, "$.rows[0].items[*].id");
        assertThat(items).doesNotContainAnyElementsOf(women.stream().map(UUID::toString).toList());
    }

    private UUID brand(String name) {
        UUID id = jdbc.sql("INSERT INTO brand_accounts (email, password_hash) VALUES (:email, 'x') RETURNING id")
            .param("email", "brand-" + UUID.randomUUID() + "@example.com").query(UUID.class).single();
        jdbc.sql("INSERT INTO brand_profiles (brand_id, name) VALUES (:id, :name)").param("id", id)
            .param("name", name).update();
        return id;
    }

    private UUID product(String name, String category, String color, String gender, String status) {
        return product(brandId, name, category, color, gender, status);
    }

    private UUID product(UUID brand, String name, String category, String color, String gender, String status) {
        return jdbc.sql("""
                INSERT INTO products (brand_id, name, price_uah, photo_url, product_url, status, published_at,
                                      category, gender, colors)
                VALUES (:b, :name, 1000, 'https://cdn.example.com/a.jpg', 'https://shop.example.com/a', :s,
                        CASE WHEN :s = 'published' THEN now() END, :category, :gender,
                        CAST(:colors AS jsonb))
                RETURNING id
                """)
            .param("b", brand).param("name", name).param("s", status).param("category", category)
            .param("gender", gender).param("colors", "[{\"name\":\"" + color + "\"}]")
            .query(UUID.class).single();
    }

    private void order(UUID buyerId, UUID product, String payment, String brandStatus) {
        String number = "FUL-2026-" + ThreadLocalRandom.current().nextInt(100_000_000, 999_999_999);
        UUID orderId = jdbc.sql("""
                INSERT INTO orders (number, buyer_id, first_name, last_name, phone, email, delivery_method,
                                    city_ref, city_name, warehouse_ref, warehouse_name, payment_method,
                                    payment_status, total_uah)
                VALUES (:n, :b, 'Софія', 'Тест', '+380501234567', 'buyer@example.com', 'np_warehouse',
                        'c', 'Київ', 'w', 'Відділення 1', 'card', :p, 1000)
                RETURNING id
                """).param("n", number).param("b", buyerId).param("p", payment).query(UUID.class).single();
        UUID brandOrder = jdbc.sql("""
                INSERT INTO brand_orders (order_id, brand_id, status, subtotal_uah, cancel_reason, cancelled_at,
                                          payment_status, amount_uah)
                VALUES (:o, :brand, :s, 1000, CASE WHEN :s = 'cancelled' THEN 'test' END,
                        CASE WHEN :s = 'cancelled' THEN now() END, :p, 1000)
                RETURNING id
                """).param("o", orderId).param("brand", brandId).param("s", brandStatus).param("p", payment)
            .query(UUID.class).single();
        UUID variant = jdbc.sql("INSERT INTO product_variants (product_id, size_label) VALUES (:p, 'M') RETURNING id")
            .param("p", product).query(UUID.class).single();
        jdbc.sql("""
                INSERT INTO order_items (brand_order_id, product_id, variant_id, product_name, size_label,
                                         unit_price_uah, quantity)
                VALUES (:bo, :p, :v, 'x', 'M', 1000, 1)
                """).param("bo", brandOrder).param("p", product).param("v", variant).update();
    }

    private MockHttpSession register(String email) throws Exception {
        return (MockHttpSession) mvc.perform(post("/api/buyer/register").with(csrf())
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"name\":\"Софія\",\"login\":\"" + email + "\",\"password\":\"secret-123\"}"))
            .andExpect(status().isCreated())
            .andReturn().getRequest().getSession(false);
    }
}
