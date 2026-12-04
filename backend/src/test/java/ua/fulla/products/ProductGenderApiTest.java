package ua.fulla.products;

import static io.zonky.test.db.AutoConfigureEmbeddedDatabase.DatabaseProvider.ZONKY;
import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.csrf;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.jayway.jsonpath.JsonPath;
import io.zonky.test.db.AutoConfigureEmbeddedDatabase;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.http.MediaType;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.mock.web.MockHttpSession;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.ResultActions;

/**
 * «Жіноче» / «Чоловіче» on embedded Postgres: «Для кого» in the cabinet card form, the feed's
 * {@code gender} filter (strict: unisex cards are in neither section), the categories of each section,
 * the schema check and imports that never override the brand's choice. The database is shared
 * with other tests: every check looks at this test's own card IDs.
 */
@SpringBootTest
@AutoConfigureMockMvc
@AutoConfigureEmbeddedDatabase(provider = ZONKY)
class ProductGenderApiTest {

    @Autowired
    MockMvc mvc;

    @Autowired
    JdbcClient jdbc;

    @Autowired
    ProductService products;

    @Autowired
    javax.sql.DataSource dataSource;

    @Test
    void createWithoutGenderGuessesItFromTheName() throws Exception {
        MockHttpSession brand = brand();
        create(brand, "Сукня міді", null).andExpect(status().isCreated())
            .andExpect(jsonPath("$.gender").value("WOMEN"));
        create(brand, "Чоловіча сорочка", null).andExpect(status().isCreated())
            .andExpect(jsonPath("$.gender").value("MEN"));
        create(brand, "Худі оверсайз", null).andExpect(status().isCreated())
            .andExpect(jsonPath("$.gender").value("UNISEX"));
    }

    @Test
    void theBrandsChoiceIsKeptAndEditable() throws Exception {
        MockHttpSession brand = brand();
        String id = id(create(brand, "Худі", "MEN").andExpect(jsonPath("$.gender").value("MEN")));
        assertThat(row(id)).containsEntry("gender", "men").containsEntry("gender_set_manually", true);

        // No gender in the body: the stored one stays.
        update(brand, id, "Худі базове", null).andExpect(status().isOk()).andExpect(jsonPath("$.gender").value("MEN"));
        update(brand, id, "Худі базове", "UNISEX").andExpect(status().isOk())
            .andExpect(jsonPath("$.gender").value("UNISEX"));
        mvc.perform(get("/api/brand/products").session(brand)).andExpect(jsonPath("$[0].gender").value("UNISEX"));
    }

    @Test
    void anUnknownGenderIsValidationFailed() throws Exception {
        create(brand(), "Сукня", "KIDS")
            .andExpect(status().isBadRequest())
            .andExpect(jsonPath("$.error.code").value("VALIDATION_FAILED"))
            .andExpect(jsonPath("$.error.fields.gender").value("VALIDATION_FAILED"));
    }

    @Test
    void womenGetOnlyWomensCardsMenOnlyMensUnisexOnlyWithoutASection() throws Exception {
        MockHttpSession brand = brand();
        String dress = published(brand, "Сукня Ліна", "WOMEN", "dresses");
        String shirt = published(brand, "Сорочка Остап", "MEN", "shirts");
        String hoodie = published(brand, "Худі Тиша", "UNISEX", "knitwear");

        // «Чоловіче»: no WOMEN and no UNISEX card at all.
        Map<String, String> men = feed("men");
        assertThat(men).containsKey(shirt).doesNotContainKeys(dress, hoodie);
        assertThat(men.values()).containsOnly("MEN");

        // «Жіноче»: no MEN and no UNISEX card at all.
        Map<String, String> women = feed("women");
        assertThat(women).containsKey(dress).doesNotContainKeys(shirt, hoodie);
        assertThat(women.values()).containsOnly("WOMEN");

        Map<String, String> all = feed(null);
        assertThat(all).containsEntry(dress, "WOMEN").containsEntry(shirt, "MEN").containsEntry(hoodie, "UNISEX");

        int menTotal = JsonPath.read(mvc.perform(get("/api/feed?limit=1&gender=men")).andReturn().getResponse()
            .getContentAsString(), "$.total");
        assertThat(menTotal).isEqualTo(men.size());
    }

    @Test
    void anUnknownSectionIsValidationFailed() throws Exception {
        mvc.perform(get("/api/feed?gender=unisex")).andExpect(status().isBadRequest())
            .andExpect(jsonPath("$.error.code").value("VALIDATION_FAILED"));
        mvc.perform(get("/api/feed?gender=kids")).andExpect(status().isBadRequest());
    }

    @Test
    void eachSectionListsOnlyCategoriesThatHaveCards() throws Exception {
        MockHttpSession brand = brand();
        published(brand, "Сукня Ліна", "WOMEN", "dresses");
        published(brand, "Сорочка Остап", "MEN", "shirts");
        published(brand, "Худі Тиша", "UNISEX", "knitwear");

        String json = mvc.perform(get("/api/feed/categories")).andExpect(status().isOk())
            .andReturn().getResponse().getContentAsString();
        List<String> women = JsonPath.read(json, "$.women");
        List<String> men = JsonPath.read(json, "$.men");
        assertThat(women).contains("dresses");
        assertThat(men).contains("shirts");
        // Only what Published cards have: compare with the database, every category in the fixed order.
        assertThat(women).isEqualTo(categoriesOf("women"));
        assertThat(men).isEqualTo(categoriesOf("men"));
    }

    @Test
    void anImportNeverOverridesTheBrandsChoice() throws Exception {
        MockHttpSession brand = brand();
        UUID brandId = jdbc.sql("SELECT brand_id FROM brand_profiles WHERE name = :n")
            .param("n", lastBrandName).query(UUID.class).single();
        String external = "/p/" + UUID.randomUUID();
        products.storeBrandImported(imported(brandId, external, ProductGender.WOMEN), true);
        UUID id = jdbc.sql("SELECT id FROM products WHERE brand_id = :b AND external_id = :e")
            .param("b", brandId).param("e", external).query(UUID.class).single();
        assertThat(row(id.toString())).containsEntry("gender", "women").containsEntry("gender_set_manually", false);

        update(brand, id.toString(), "Сукня Ліна", "UNISEX").andExpect(status().isOk());
        products.storeBrandImported(imported(brandId, external, ProductGender.WOMEN), true);
        assertThat(row(id.toString())).containsEntry("gender", "unisex").containsEntry("gender_set_manually", true);
    }

    @Test
    void theRecomputeNeverTouchesTheBrandsChoice() throws Exception {
        MockHttpSession brand = brand();
        UUID brandId = jdbc.sql("SELECT brand_id FROM brand_profiles WHERE name = :n")
            .param("n", lastBrandName).query(UUID.class).single();
        String external = "/p/" + UUID.randomUUID();
        products.storeBrandImported(imported(brandId, external, ProductGender.WOMEN), true);
        UUID id = jdbc.sql("SELECT id FROM products WHERE brand_id = :b AND external_id = :e")
            .param("b", brandId).param("e", external).query(UUID.class).single();
        // The brand says men's; the name «Сукня Ліна» would say women's.
        update(brand, id.toString(), "Сукня Ліна для нього", "MEN").andExpect(status().isOk());
        jdbc.sql("UPDATE products SET name = 'Сукня жіноча' WHERE id = :id").param("id", id).update();

        try (var connection = dataSource.getConnection()) {
            GenderBackfill.recompute(connection);
        }
        products.storeBrandImported(imported(brandId, external, ProductGender.WOMEN), true);
        assertThat(row(id.toString())).containsEntry("gender", "men").containsEntry("gender_set_manually", true);
    }

    @Test
    void theDatabaseRefusesAnUnknownGender() throws Exception {
        String id = id(create(brand(), "Сукня", null));
        assertThatThrownBy(() -> jdbc.sql("UPDATE products SET gender = 'kids' WHERE id = :id")
                .param("id", UUID.fromString(id)).update())
            .isInstanceOf(DataIntegrityViolationException.class)
            .hasMessageContaining("products_gender_known");
    }

    @Test
    void countsByBrandAfterAnImport() throws Exception {
        MockHttpSession brand = brand();
        published(brand, "Сукня Ліна", null, "dresses");
        published(brand, "Чоловічі штани", null, "trousers");
        published(brand, "Худі Тиша", null, "knitwear");
        assertThat(products.genderCountsByBrand())
            .contains(new GenderCount(lastBrandName, 1, 1, 1));
    }

    // ---------- helpers ----------

    private List<String> categoriesOf(String section) {
        List<String> present = jdbc.sql("""
                SELECT DISTINCT category FROM products
                WHERE status = 'published' AND gender = :g
                """).param("g", section).query(String.class).list();
        return ProductCategory.keys().stream().filter(present::contains).toList();
    }

    /** ID → gender of every card in the feed (all pages), of one section or (null) all of them. */
    private Map<String, String> feed(String gender) throws Exception {
        Map<String, String> cards = new HashMap<>();
        String cursor = null;
        do {
            var request = get("/api/feed").param("limit", "1000");
            if (gender != null) {
                request.param("gender", gender);
            }
            if (cursor != null) {
                request.param("cursor", cursor);
            }
            String json = mvc.perform(request).andExpect(status().isOk()).andReturn().getResponse()
                .getContentAsString();
            List<String> ids = JsonPath.read(json, "$.items[*].id");
            List<String> genders = JsonPath.read(json, "$.items[*].gender");
            for (int i = 0; i < ids.size(); i++) {
                cards.put(ids.get(i), genders.get(i));
            }
            cursor = JsonPath.read(json, "$.nextCursor");
        } while (cursor != null);
        return cards;
    }

    private String published(MockHttpSession brand, String name, String gender, String category) throws Exception {
        String id = id(mvc.perform(post("/api/brand/products").with(csrf()).session(brand)
            .contentType(MediaType.APPLICATION_JSON).content(body(name, gender, category))).andExpect(status().isCreated()));
        mvc.perform(post("/api/brand/products/" + id + "/publish").with(csrf()).session(brand))
            .andExpect(status().isOk());
        return id;
    }

    private static BrandImportedCard imported(UUID brandId, String external, ProductGender gender) {
        return new BrandImportedCard(brandId, external, "https://brand.example.com" + external, "Сукня Ліна", 2400,
            "https://cdn.example.com/x.jpg", "https://brand.example.com" + external, List.of(), new ArrayList<>(),
            null, null, ProductCategory.DRESSES, gender);
    }

    private ResultActions create(MockHttpSession brand, String name, String gender) throws Exception {
        return mvc.perform(post("/api/brand/products").with(csrf()).session(brand)
            .contentType(MediaType.APPLICATION_JSON).content(body(name, gender, null)));
    }

    private ResultActions update(MockHttpSession brand, String id, String name, String gender) throws Exception {
        return mvc.perform(put("/api/brand/products/" + id).with(csrf()).session(brand)
            .contentType(MediaType.APPLICATION_JSON).content(body(name, gender, null)));
    }

    private static String body(String name, String gender, String category) {
        return "{\"name\":\"" + name + "\",\"priceUah\":2400,\"photoImageId\":null,"
            + "\"photoUrl\":\"https://cdn.example.com/x.jpg\",\"productUrl\":\"https://brand.example.com/x\""
            + (category == null ? "" : ",\"category\":\"" + category + "\"")
            + (gender == null ? "" : ",\"gender\":\"" + gender + "\"") + "}";
    }

    private static String id(ResultActions result) throws Exception {
        return JsonPath.read(result.andReturn().getResponse().getContentAsString(), "$.id");
    }

    private Map<String, Object> row(String id) {
        return jdbc.sql("SELECT gender, gender_set_manually FROM products WHERE id = :id")
            .param("id", UUID.fromString(id)).query().singleRow();
    }

    /** The name of the brand {@link #brand()} registered last. */
    private String lastBrandName;

    /** A registered brand with a unique name and consent. */
    private MockHttpSession brand() throws Exception {
        String name = "Gender Brand " + UUID.randomUUID().toString().substring(0, 8);
        lastBrandName = name;
        MockHttpSession session = (MockHttpSession) mvc.perform(post("/api/brand/register").with(csrf())
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"email\":\"brand-" + UUID.randomUUID() + "@example.com\",\"password\":\"secret-123\","
                    + "\"contactName\":\"Olena\",\"name\":\"" + name + "\",\"websiteUrl\":\"https://brand.example.com\"}"))
            .andExpect(status().isCreated())
            .andReturn().getRequest().getSession(false);
        mvc.perform(put("/api/brand/profile").with(csrf()).session(session)
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"name\":\"" + name + "\",\"logoImageId\":null,\"logoUrl\":null,\"consentGiven\":true}"))
            .andExpect(status().isOk());
        return session;
    }
}
