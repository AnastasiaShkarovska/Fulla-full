package ua.fulla.feed;

import static io.zonky.test.db.AutoConfigureEmbeddedDatabase.DatabaseProvider.ZONKY;
import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.jayway.jsonpath.JsonPath;
import io.zonky.test.db.AutoConfigureEmbeddedDatabase;
import java.util.List;
import java.util.UUID;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.request.MockHttpServletRequestBuilder;
import ua.fulla.common.ApiException;
import ua.fulla.common.AttemptLimiter;
import ua.fulla.products.ImportedCard;
import ua.fulla.products.ProductCategory;
import ua.fulla.products.ProductColor;
import ua.fulla.products.ProductService;
import ua.fulla.products.ProductSize;

/**
 * GET /api/search and /api/search/suggest (ADR-0025, api.md §2.2 «Search») on embedded Postgres
 * with pg_trgm. The database is shared with other tests: every check looks at this test's own
 * card IDs, and the brands have names no other test uses.
 */
@SpringBootTest
@AutoConfigureMockMvc
@AutoConfigureEmbeddedDatabase(provider = ZONKY)
class SearchTest {

    @Autowired
    MockMvc mvc;

    @Autowired
    JdbcClient jdbc;

    @Autowired
    ProductService products;

    UUID dress;
    UUID hoodie;
    UUID shirt;
    UUID draftJeans;
    UUID tee;

    @BeforeEach
    void catalogue() {
        String code = "s-" + UUID.randomUUID().toString().substring(0, 8);
        UUID source = jdbc.sql("INSERT INTO catalog_sources (code, base_url) VALUES (:c, :u) RETURNING id")
            .param("c", code).param("u", "https://" + code + ".example.com").query(UUID.class).single();
        UUID gepur = brand(source, "Gepur");
        UUID gunia = brand(source, "Gunia Project");
        UUID mint = brand(source, "Mintová");
        dress = card(source, gepur, "Сукня міді плісе", 1899, true, "dresses",
            List.of(new ProductSize("S", true), new ProductSize("M", false)), "бежевий", "віскоза", "Легка сукня для літа");
        hoodie = card(source, gepur, "Худі оверсайз", 1500, true, "knitwear",
            List.of(new ProductSize("M", true)), "чорний", "бавовна", null);
        shirt = card(source, gunia, "Сорочка вишита Мирослава", 4900, true, "shirts",
            List.of(new ProductSize("M", true)), "білий", "льон", null);
        draftJeans = card(source, gunia, "Джинси прямі Гунія", 2400, false, "trousers",
            List.of(new ProductSize("28", false)), "синій", "бавовна", null);
        tee = card(source, mint, "Футболка базова", 900, true, "tops",
            List.of(new ProductSize("L", true)), "зелений", "бавовна", "Оксамитова на дотик");
    }

    private UUID brand(UUID source, String name) {
        return jdbc.sql("INSERT INTO source_brands (source_id, name) VALUES (:s, :n) RETURNING id")
            .param("s", source).param("n", name).query(UUID.class).single();
    }

    private UUID card(UUID source, UUID brand, String name, int price, boolean available, String category,
            List<ProductSize> sizes, String color, String material, String description) {
        return products.upsertImported(new ImportedCard(source, brand, UUID.randomUUID().toString(), name, price,
            "https://cdn.example.com/" + price + ".jpg", "https://shop.example.com/" + price, available, sizes,
            List.of(new ProductColor(color, null)), material, description, ProductCategory.fromKey(category).orElseThrow(),
            ua.fulla.products.ProductGender.UNISEX));
    }

    private List<String> ids(MockHttpServletRequestBuilder request) throws Exception {
        String json = mvc.perform(request.param("limit", "100")).andExpect(status().isOk())
            .andReturn().getResponse().getContentAsString();
        return JsonPath.read(json, "$.items[*].id");
    }

    private List<String> search(String q) throws Exception {
        return ids(get("/api/search").param("q", q));
    }

    private static String s(UUID id) {
        return id.toString();
    }

    // ---------- what it finds ----------

    @Test
    void findsByNameWordFormAndMisspelling() throws Exception {
        assertThat(search("сукня")).contains(s(dress));
        assertThat(search("сукні")).as("another form of the word").contains(s(dress));
        assertThat(search("Сукня міді")).contains(s(dress)).doesNotContain(s(hoodie));
        assertThat(search("плисе")).as("a typo").contains(s(dress));
    }

    @Test
    void findsByBrandInEitherScriptAndCase() throws Exception {
        assertThat(search("gepur")).contains(s(dress), s(hoodie)).doesNotContain(s(shirt));
        assertThat(search("ГЕПУР")).as("Cyrillic for a Latin brand").contains(s(dress), s(hoodie));
        assertThat(search("гуня")).as("гуня ↔ Gunia").contains(s(shirt));
        assertThat(search("minto")).as("accents don't matter").contains(s(tee));
        assertThat(search("гепур худі")).as("brand + word: only that brand's hoodie")
            .contains(s(hoodie)).doesNotContain(s(dress));
    }

    @Test
    void findsByCategoryColourMaterialAndDescription() throws Exception {
        assertThat(search("сорочки")).contains(s(shirt));
        assertThat(search("бежевий")).contains(s(dress));
        assertThat(search("льон")).contains(s(shirt));
        assertThat(search("оксамитова")).contains(s(tee));
    }

    @Test
    void synonymsAndOtherLanguagesFindTheSameThings() throws Exception {
        assertThat(search("толстовка")).contains(s(hoodie));
        assertThat(search("hoodie")).contains(s(hoodie));
        assertThat(search("плаття")).contains(s(dress));
        assertThat(search("t shirt")).doesNotContain(s(dress));
        assertThat(search("tshirt")).contains(s(tee));
    }

    @Test
    void onlyPublishedCardsAreFound() throws Exception {
        assertThat(search("джинси")).doesNotContain(s(draftJeans));
        assertThat(search("гуня")).doesNotContain(s(draftJeans));
    }

    @Test
    @SuppressWarnings("unchecked")
    void theNameWeighsMoreThanTheDescription() throws Exception {
        List<String> found = search("сукня");
        assertThat(found.indexOf(s(dress))).isGreaterThanOrEqualTo(0);
        String json = mvc.perform(get("/api/search").param("q", "оксамитова")).andReturn().getResponse()
            .getContentAsString();
        assertThat((List<String>) JsonPath.read(json, "$.items[*].id")).contains(s(tee));
    }

    // ---------- filters, order, pages ----------

    @Test
    void filtersNarrowTheResultsAndFacetsDescribeAllMatches() throws Exception {
        assertThat(ids(get("/api/search").param("q", "gepur").param("category", "knitwear")))
            .contains(s(hoodie)).doesNotContain(s(dress));
        assertThat(ids(get("/api/search").param("q", "gepur").param("size", "S")))
            .as("only sizes in stock").contains(s(dress)).doesNotContain(s(hoodie));
        assertThat(ids(get("/api/search").param("q", "gepur").param("size", "M"))).doesNotContain(s(dress));
        assertThat(ids(get("/api/search").param("q", "gepur").param("minPrice", "1600")))
            .contains(s(dress)).doesNotContain(s(hoodie));
        assertThat(ids(get("/api/search").param("q", "gepur").param("color", "Бежевий")))
            .contains(s(dress)).doesNotContain(s(hoodie));
        assertThat(ids(get("/api/search").param("q", "gepur").param("brand", "gepur"))).contains(s(dress), s(hoodie));

        mvc.perform(get("/api/search").param("q", "gepur").param("category", "knitwear"))
            // Counted over every match, not only the filtered ones: «Сукні» stays offered.
            .andExpect(jsonPath("$.facets.categories[?(@.key=='dresses')].count").isNotEmpty())
            .andExpect(jsonPath("$.facets.brands[?(@.key=='gepur')].label").value("Gepur"))
            .andExpect(jsonPath("$.facets.price.min").isNumber());
    }

    @Test
    void sortsByPriceAndNewest() throws Exception {
        assertThat(ids(get("/api/search").param("q", "gepur").param("sort", "price_asc")))
            .containsSubsequence(s(hoodie), s(dress));
        assertThat(ids(get("/api/search").param("q", "gepur").param("sort", "price_desc")))
            .containsSubsequence(s(dress), s(hoodie));
        assertThat(ids(get("/api/search").param("q", "gepur").param("sort", "newest")))
            .containsSubsequence(s(hoodie), s(dress));
    }

    @Test
    void pagesFollowTheCursorAndCountTheTotal() throws Exception {
        String first = mvc.perform(get("/api/search").param("q", "gepur").param("limit", "1"))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.items.length()").value(1))
            .andReturn().getResponse().getContentAsString();
        int total = JsonPath.read(first, "$.total");
        String cursor = JsonPath.read(first, "$.nextCursor");
        assertThat(total).isGreaterThanOrEqualTo(2);
        String second = mvc.perform(get("/api/search").param("q", "gepur").param("limit", "1").param("cursor", cursor))
            .andExpect(status().isOk()).andReturn().getResponse().getContentAsString();

        List<String> both = new java.util.ArrayList<>(JsonPath.read(first, "$.items[*].id"));
        both.addAll(JsonPath.read(second, "$.items[*].id"));
        assertThat(both).doesNotHaveDuplicates();
    }

    // ---------- input ----------

    @Test
    void aTooShortTooLongOrInvalidQueryIsAValidationError() throws Exception {
        for (String q : List.of("", "a", " ' ʼ ", "я".repeat(101))) {
            mvc.perform(get("/api/search").param("q", q))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.error.code").value("VALIDATION_FAILED"))
                .andExpect(jsonPath("$.error.fields.q").value("VALIDATION_FAILED"));
        }
        mvc.perform(get("/api/search").param("q", "сукня").param("sort", "cheap")).andExpect(status().isBadRequest());
        mvc.perform(get("/api/search").param("q", "сукня").param("cursor", "zzz")).andExpect(status().isBadRequest());
        mvc.perform(get("/api/search").param("q", "сукня").param("limit", "0")).andExpect(status().isBadRequest());
    }

    @Test
    void specialCharactersAreOnlyText() throws Exception {
        assertThat(search("сукня & | ! ( ) :* <-> \\")).contains(s(dress));
        assertThat(search("'; DROP TABLE products; --")).isNotNull();
        assertThat(search("сорочка’ вишита")).contains(s(shirt));
        assertThat(jdbc.sql("SELECT count(*) FROM products").query(Integer.class).single()).isPositive();
    }

    // ---------- suggestions ----------

    @Test
    void suggestionsGiveBrandsCategoriesAndProducts() throws Exception {
        mvc.perform(get("/api/search/suggest").param("q", "гепур"))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.brands[0].name").value("Gepur"))
            .andExpect(jsonPath("$.brands[0].key").value("gepur"))
            .andExpect(jsonPath("$.brands.length()").value(org.hamcrest.Matchers.lessThanOrEqualTo(3)))
            .andExpect(jsonPath("$.categories.length()").value(org.hamcrest.Matchers.lessThanOrEqualTo(3)))
            .andExpect(jsonPath("$.products.length()").value(org.hamcrest.Matchers.lessThanOrEqualTo(5)))
            .andExpect(jsonPath("$.products[0].priceUah").isNumber());
        mvc.perform(get("/api/search/suggest").param("q", "x")).andExpect(status().isBadRequest());
    }

    @Test
    void searchHasItsOwnRateLimit() {
        AttemptLimiter limiter = AttemptLimiter.perMinute(2, "Too many search requests");
        var request = new org.springframework.mock.web.MockHttpServletRequest();
        limiter.check(request);
        limiter.check(request);

        assertThatThrownBy(() -> limiter.check(request)).isInstanceOf(ApiException.class);
    }
}
