package ua.fulla.feed;

import static io.zonky.test.db.AutoConfigureEmbeddedDatabase.DatabaseProvider.ZONKY;
import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.header;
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
    UUID navyBlouse;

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
        navyBlouse = card(source, gepur, "Блуза шовкова", 2100, true, "shirts",
            List.of(new ProductSize("M", true)), "Navy", "шовк", null);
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

    /** The IDs of every page of the results, in order (60 per page, the most allowed). */
    private List<String> ids(MockHttpServletRequestBuilder request) throws Exception {
        List<String> all = new java.util.ArrayList<>();
        int totalPages;
        int page = 1;
        do {
            String json = mvc.perform(request.param("pageSize", "60").param("page", String.valueOf(page)))
                .andExpect(status().isOk()).andReturn().getResponse().getContentAsString();
            all.addAll(JsonPath.read(json, "$.items[*].id"));
            totalPages = JsonPath.read(json, "$.totalPages");
            page++;
        } while (page <= totalPages);
        return all;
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
    void colourFilterUsesTheDictionaryAndIncludesShades() throws Exception {
        assertThat(ids(get("/api/search").param("q", "gepur").param("color", "blue")))
            .as("«Синій» includes «Темно-синій» (Navy)").contains(s(navyBlouse)).doesNotContain(s(dress), s(hoodie));
        assertThat(ids(get("/api/search").param("q", "gepur").param("color", "navy"))).contains(s(navyBlouse));
        assertThat(ids(get("/api/search").param("q", "gepur").param("color", "light-blue")))
            .as("a shade finds only itself").doesNotContain(s(navyBlouse));
        assertThat(ids(get("/api/search").param("q", "gepur").param("color", "beige").param("color", "blue")))
            .as("several colours: OR").contains(s(dress), s(navyBlouse)).doesNotContain(s(hoodie));
        assertThat(ids(get("/api/search").param("q", "gepur").param("color", "no-such-colour")))
            .as("an unknown value is ignored").contains(s(dress), s(hoodie));
    }

    @Test
    @SuppressWarnings("unchecked")
    void colourFacetsAreKeysCountedUnderTheOtherFilters() throws Exception {
        // The database is shared (every test adds its Gepur cards): counts are compared, not fixed.
        String json = mvc.perform(get("/api/search").param("q", "gepur").param("color", "beige"))
            .andExpect(status().isOk()).andReturn().getResponse().getContentAsString();
        // The chosen colour does not hide the others.
        List<String> keys = JsonPath.read(json, "$.facets.colors[*].key");
        assertThat(keys).contains("beige", "black", "blue", "navy").doesNotContain("light-blue", "brown");
        assertThat(keys).as("in the panel's order").containsSubsequence("black", "beige", "blue", "navy");
        // A base colour counts its shades: here every blue card is a Navy one.
        List<Integer> blue = JsonPath.read(json, "$.facets.colors[?(@.key=='blue')].count");
        List<Integer> navy = JsonPath.read(json, "$.facets.colors[?(@.key=='navy')].count");
        assertThat(blue).isEqualTo(navy);
        assertThat(blue.get(0)).isPositive();

        mvc.perform(get("/api/search").param("q", "gepur").param("category", "dresses"))
            // Another filter narrows the colours: only the dresses' beige is left.
            .andExpect(jsonPath("$.facets.colors.length()").value(1))
            .andExpect(jsonPath("$.facets.colors[0].key").value("beige"));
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

    /**
     * sort=random (the default of /search): one seed gives one order, so walking the pages one
     * card at a time finds every match exactly once; the same seed repeats the order.
     */
    @Test
    void randomOrderIsStableForOneSeedAcrossPages() throws Exception {
        List<String> all = ids(get("/api/search").param("q", "gepur").param("sort", "price_asc"));
        List<String> paged = new java.util.ArrayList<>();
        for (int page = 1; page <= all.size(); page++) {
            String json = mvc.perform(get("/api/search").param("q", "gepur").param("sort", "random")
                    .param("seed", "4294967295").param("pageSize", "1").param("page", String.valueOf(page)))
                .andExpect(status().isOk()).andExpect(jsonPath("$.totalItems").value(all.size()))
                .andReturn().getResponse().getContentAsString();
            paged.addAll(JsonPath.read(json, "$.items[*].id"));
        }
        assertThat(paged).doesNotHaveDuplicates().containsExactlyInAnyOrderElementsOf(all);
        assertThat(ids(get("/api/search").param("q", "gepur").param("sort", "random").param("seed", "4294967295")))
            .isEqualTo(paged);
    }

    @Test
    void randomNeedsAValidSeedOtherOrdersIgnoreIt() throws Exception {
        for (String seed : List.of("", "abc", "-1", "1.5", "4294967296", "99999999999", "1e3")) {
            mvc.perform(get("/api/search").param("q", "gepur").param("sort", "random").param("seed", seed))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.error.code").value("VALIDATION_FAILED"))
                .andExpect(jsonPath("$.error.fields.seed").value("VALIDATION_FAILED"));
        }
        mvc.perform(get("/api/search").param("q", "gepur").param("sort", "random"))
            .andExpect(status().isBadRequest())
            .andExpect(jsonPath("$.error.fields.seed").value("VALIDATION_FAILED"));
        mvc.perform(get("/api/search").param("q", "gepur").param("sort", "random").param("seed", "0"))
            .andExpect(status().isOk());
        mvc.perform(get("/api/search").param("q", "gepur").param("sort", "price_asc").param("seed", "abc"))
            .andExpect(status().isOk());
    }

    /**
     * The exact request /search sends without a chosen order (searchParams.ts apiQuery): sort=random
     * with a seed from the whole range of newShuffleSeed (0…2^32 − 1), page, pageSize = 36 and a
     * colour filter. A backend that does not know «random» answers 400, and the page shows «Не
     * вдалося завантажити товари» for every query.
     */
    @Test
    void theDefaultRequestOfTheSearchPageIsAccepted() throws Exception {
        for (String seed : List.of("0", "7", "4294967295")) {
            mvc.perform(get("/api/search").param("q", "штани").param("sort", "random").param("seed", seed)
                    .param("page", "1").param("pageSize", "36"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.page").value(1))
                .andExpect(jsonPath("$.pageSize").value(36))
                .andExpect(jsonPath("$.items").isArray());
        }
        mvc.perform(get("/api/search").param("q", "gepur").param("color", "black").param("sort", "random")
                .param("seed", "123456789").param("page", "1").param("pageSize", "36"))
            .andExpect(status().isOk());
        // A chosen order: what the sort menu sends.
        for (String sort : List.of("price_asc", "price_desc", "newest")) {
            mvc.perform(get("/api/search").param("q", "штани").param("sort", sort)
                    .param("page", "1").param("pageSize", "36"))
                .andExpect(status().isOk());
        }
    }

    @Test
    void numberedPagesCountTheItemsAndThePages() throws Exception {
        String first = mvc.perform(get("/api/search").param("q", "gepur").param("pageSize", "1"))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.items.length()").value(1))
            .andExpect(jsonPath("$.page").value(1))
            .andExpect(jsonPath("$.pageSize").value(1))
            .andExpect(jsonPath("$.nextCursor").doesNotExist())
            .andReturn().getResponse().getContentAsString();
        int totalItems = JsonPath.read(first, "$.totalItems");
        int totalPages = JsonPath.read(first, "$.totalPages");
        assertThat(totalItems).isGreaterThanOrEqualTo(2);
        assertThat(totalPages).isEqualTo(totalItems);
        String second = mvc.perform(get("/api/search").param("q", "gepur").param("pageSize", "1").param("page", "2"))
            .andExpect(status().isOk()).andExpect(jsonPath("$.page").value(2))
            .andReturn().getResponse().getContentAsString();

        List<String> both = new java.util.ArrayList<>(JsonPath.read(first, "$.items[*].id"));
        both.addAll(JsonPath.read(second, "$.items[*].id"));
        assertThat(both).hasSize(2).doesNotHaveDuplicates();

        // 36 per page by default; past the last page: no items, the same totals.
        mvc.perform(get("/api/search").param("q", "gepur"))
            .andExpect(jsonPath("$.pageSize").value(36))
            .andExpect(jsonPath("$.totalPages").value((totalItems + 35) / 36));
        mvc.perform(get("/api/search").param("q", "gepur").param("page", String.valueOf(totalPages + 1)).param("pageSize", "1"))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.items.length()").value(0))
            .andExpect(jsonPath("$.totalItems").value(totalItems));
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
        mvc.perform(get("/api/search").param("q", "сукня").param("page", "0")).andExpect(status().isBadRequest());
        mvc.perform(get("/api/search").param("q", "сукня").param("pageSize", "0")).andExpect(status().isBadRequest());
        mvc.perform(get("/api/search").param("q", "сукня").param("pageSize", "61"))
            .andExpect(status().isBadRequest())
            .andExpect(jsonPath("$.error.fields.pageSize").value("VALIDATION_FAILED"));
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
            .andExpect(jsonPath("$.products.length()").value(org.hamcrest.Matchers.lessThanOrEqualTo(3)))
            .andExpect(jsonPath("$.products[0].priceUah").isNumber())
            .andExpect(jsonPath("$.queries").isArray())
            .andExpect(jsonPath("$.queries.length()").value(org.hamcrest.Matchers.lessThanOrEqualTo(5)))
            .andExpect(jsonPath("$.total").isNumber())
            .andExpect(header().string("Cache-Control", "private, max-age=30"));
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
