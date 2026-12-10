package ua.fulla.buyer;

import static io.zonky.test.db.AutoConfigureEmbeddedDatabase.DatabaseProvider.ZONKY;
import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.csrf;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import io.zonky.test.db.AutoConfigureEmbeddedDatabase;
import java.util.UUID;
import org.hamcrest.Matchers;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.http.MediaType;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.mock.web.MockHttpSession;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.request.MockHttpServletRequestBuilder;
import tools.jackson.databind.json.JsonMapper;

/**
 * «Твій стиль»: GET / PUT /api/me/style-preferences. Only a buyer; only known values (brands of
 * the catalogue, the «Колір» colours, the fixed keys); the whole set replaced on every save.
 */
@SpringBootTest
@AutoConfigureMockMvc
@AutoConfigureEmbeddedDatabase(provider = ZONKY)
class StylePreferencesTest {

    @Autowired
    MockMvc mvc;

    @Autowired
    JdbcClient jdbc;

    String brandName;
    String brandKey;

    @BeforeEach
    void aBrandWithAPublishedCard() throws Exception {
        brandName = "Стиль " + UUID.randomUUID().toString().substring(0, 8);
        UUID brandId = jdbc.sql("INSERT INTO brand_accounts (email, password_hash) VALUES (:email, 'x') RETURNING id")
            .param("email", "brand-" + UUID.randomUUID() + "@example.com").query(UUID.class).single();
        jdbc.sql("INSERT INTO brand_profiles (brand_id, name) VALUES (:id, :name)")
            .param("id", brandId).param("name", brandName).update();
        jdbc.sql("""
                INSERT INTO products (brand_id, name, price_uah, photo_url, product_url, status, published_at)
                VALUES (:brand, 'Сукня', 2400, 'https://cdn.example.com/a.jpg', 'https://shop.example.com/a',
                        'published', now())
                """).param("brand", brandId).update();
        String brands = mvc.perform(get("/api/brands")).andReturn().getResponse().getContentAsString();
        for (var node : JsonMapper.builder().build().readTree(brands)) {
            if (node.get("name").asString().equals(brandName)) {
                brandKey = node.get("key").asString();
            }
        }
        assertThat(brandKey).isNotNull();
    }

    @Test
    void onlyABuyerWithCsrf() throws Exception {
        mvc.perform(get("/api/me/style-preferences")).andExpect(status().isUnauthorized());
        MockHttpSession buyer = buyer();
        mvc.perform(put("/api/me/style-preferences").session(buyer).contentType(MediaType.APPLICATION_JSON)
                .content("{}"))
            .andExpect(status().isForbidden());
    }

    @Test
    void aBuyerWhoNeverSavedGetsTheEmptySetWithThePersonalFeedOn() throws Exception {
        mvc.perform(get("/api/me/style-preferences").session(buyer()))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.brands").isEmpty())
            .andExpect(jsonPath("$.colors").isEmpty())
            .andExpect(jsonPath("$.dislikedColors").isEmpty())
            .andExpect(jsonPath("$.styles").isEmpty())
            .andExpect(jsonPath("$.topSizes").isEmpty())
            .andExpect(jsonPath("$.bottomSizes").isEmpty())
            .andExpect(jsonPath("$.categories").isEmpty())
            .andExpect(jsonPath("$.fits").isEmpty())
            .andExpect(jsonPath("$.occasions").isEmpty())
            .andExpect(jsonPath("$.budgetMinUah").value(Matchers.nullValue()))
            .andExpect(jsonPath("$.budgetMaxUah").value(Matchers.nullValue()))
            .andExpect(jsonPath("$.personalFeed").value(true))
            .andExpect(jsonPath("$.updatedAt").value(Matchers.nullValue()));
    }

    @Test
    void savesTheWholeSetAndReadsItBack() throws Exception {
        MockHttpSession buyer = buyer();
        String body = """
            {"brands":["%s","%s"],"colors":["black","light-blue"],"dislikedColors":["orange"],
             "styles":["casual","minimal"],"topSizes":["S","M"],"bottomSizes":["S","28"],
             "categories":["dresses","knitwear"],"fits":["oversized"],"occasions":["office","date"],
             "budgetMinUah":500,"budgetMaxUah":3000,"personalFeed":false}
            """.formatted(brandKey, brandKey);
        mvc.perform(save(buyer, body))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.brands").value(Matchers.contains(brandKey)))
            .andExpect(jsonPath("$.updatedAt").isNotEmpty());
        mvc.perform(get("/api/me/style-preferences").session(buyer))
            .andExpect(jsonPath("$.brands").value(Matchers.contains(brandKey)))
            .andExpect(jsonPath("$.colors").value(Matchers.contains("black", "light-blue")))
            .andExpect(jsonPath("$.dislikedColors").value(Matchers.contains("orange")))
            .andExpect(jsonPath("$.styles").value(Matchers.contains("casual", "minimal")))
            .andExpect(jsonPath("$.topSizes").value(Matchers.contains("S", "M")))
            .andExpect(jsonPath("$.bottomSizes").value(Matchers.contains("S", "28")))
            .andExpect(jsonPath("$.categories").value(Matchers.contains("dresses", "knitwear")))
            .andExpect(jsonPath("$.fits").value(Matchers.contains("oversized")))
            .andExpect(jsonPath("$.occasions").value(Matchers.contains("office", "date")))
            .andExpect(jsonPath("$.budgetMinUah").value(500))
            .andExpect(jsonPath("$.budgetMaxUah").value(3000))
            .andExpect(jsonPath("$.personalFeed").value(false));

        // «Скинути все»: the empty set replaces everything.
        mvc.perform(save(buyer, "{}"))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.brands").isEmpty())
            .andExpect(jsonPath("$.budgetMaxUah").value(Matchers.nullValue()))
            .andExpect(jsonPath("$.personalFeed").value(true));
        assertThat(jdbc.sql("SELECT count(*) FROM buyer_style_preferences WHERE buyer_id = :id")
            .param("id", buyerId(buyer)).query(Long.class).single()).isEqualTo(1);
    }

    @Test
    void unknownValuesAreRefusedWithTheirField() throws Exception {
        MockHttpSession buyer = buyer();
        expectField(buyer, "{\"brands\":[\"no-such-brand\"]}", "brands");
        expectField(buyer, "{\"colors\":[\"rainbow\"]}", "colors");
        expectField(buyer, "{\"dislikedColors\":[\"Black\"]}", "dislikedColors");
        expectField(buyer, "{\"colors\":[\"black\"],\"dislikedColors\":[\"black\"]}", "dislikedColors");
        expectField(buyer, "{\"styles\":[\"punk\"]}", "styles");
        expectField(buyer, "{\"topSizes\":[\"XXL\"]}", "topSizes");
        expectField(buyer, "{\"bottomSizes\":[\"36\"]}", "bottomSizes");
        expectField(buyer, "{\"categories\":[\"other\"]}", "categories");
        expectField(buyer, "{\"categories\":[\"hats\"]}", "categories");
        expectField(buyer, "{\"fits\":[\"baggy\"]}", "fits");
        expectField(buyer, "{\"occasions\":[\"gym\"]}", "occasions");
        expectField(buyer, "{\"budgetMinUah\":-1}", "budgetMinUah");
        expectField(buyer, "{\"budgetMaxUah\":0}", "budgetMaxUah");
        expectField(buyer, "{\"budgetMinUah\":3000,\"budgetMaxUah\":1000}", "budgetMaxUah");
        expectField(buyer, "{\"budgetMaxUah\":20001}", "budgetMaxUah");
        // Nothing was stored by the refused requests.
        assertThat(jdbc.sql("SELECT count(*) FROM buyer_style_preferences WHERE buyer_id = :id")
            .param("id", buyerId(buyer)).query(Long.class).single()).isZero();
    }

    @Test
    void duplicatesAreDroppedTheOrderKept() throws Exception {
        mvc.perform(save(buyer(), "{\"colors\":[\"red\",\"black\",\"red\"],\"styles\":[\"sport\",\"sport\"]}"))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.colors").value(Matchers.contains("red", "black")))
            .andExpect(jsonPath("$.styles").value(Matchers.contains("sport")));
    }

    // ---------- helpers ----------

    private void expectField(MockHttpSession buyer, String body, String field) throws Exception {
        mvc.perform(save(buyer, body))
            .andExpect(status().isBadRequest())
            .andExpect(jsonPath("$.error.code").value("VALIDATION_FAILED"))
            .andExpect(jsonPath("$.error.fields." + field).value("VALIDATION_FAILED"));
    }

    private MockHttpServletRequestBuilder save(MockHttpSession buyer, String body) {
        return put("/api/me/style-preferences").with(csrf()).session(buyer)
            .contentType(MediaType.APPLICATION_JSON).content(body);
    }

    private final java.util.Map<MockHttpSession, String> emails = new java.util.HashMap<>();

    private MockHttpSession buyer() throws Exception {
        String email = "style-" + UUID.randomUUID() + "@example.com";
        MockHttpSession session = (MockHttpSession) mvc.perform(post("/api/buyer/register").with(csrf())
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"name\":\"Софія\",\"login\":\"" + email + "\",\"password\":\"secret-123\"}"))
            .andExpect(status().isCreated())
            .andReturn().getRequest().getSession(false);
        emails.put(session, email);
        return session;
    }

    private UUID buyerId(MockHttpSession buyer) {
        return jdbc.sql("SELECT id FROM buyer_accounts WHERE email = :email").param("email", emails.get(buyer))
            .query(UUID.class).single();
    }
}
