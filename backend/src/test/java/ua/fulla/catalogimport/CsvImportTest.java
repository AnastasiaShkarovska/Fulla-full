package ua.fulla.catalogimport;

import static io.zonky.test.db.AutoConfigureEmbeddedDatabase.DatabaseProvider.ZONKY;
import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.hamcrest.Matchers.containsInAnyOrder;
import static org.hamcrest.Matchers.hasSize;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.csrf;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.multipart;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.jayway.jsonpath.JsonPath;
import io.zonky.test.db.AutoConfigureEmbeddedDatabase;
import java.nio.charset.StandardCharsets;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import java.util.concurrent.atomic.AtomicInteger;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.http.MediaType;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.mock.web.MockHttpSession;
import org.springframework.mock.web.MockMultipartFile;
import org.springframework.test.context.bean.override.convention.TestBean;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.ResultActions;
import ua.fulla.products.BrandImportedCard;
import ua.fulla.products.ProductCategory;
import ua.fulla.products.ProductService;

/**
 * Brand CSV import (ADR-0017, addendum 2026-12-02 (3)) end to end on embedded Postgres, with the
 * sample files of src/test/resources/csvimport: UTF-8 with «,», windows-1251 with «;», rows with
 * problems; re-uploads by «Артикул», «Немає у файлі», the file checks and access. Photos are
 * "opened" on the {@link FakeWeb}: nothing real is contacted.
 */
@SpringBootTest
@AutoConfigureMockMvc
@AutoConfigureEmbeddedDatabase(provider = ZONKY)
class CsvImportTest {

    static final FakeWeb WEB = new FakeWeb();
    static final String IMG = "https://cdn.lileya.example/img/";

    static {
        for (String name : List.of("dress-1.jpg", "dress-1-back.jpg", "shirt-2.webp", "trousers-3.png", "sweater.jpg",
                "skirt.jpg", "coat.jpg", "tee.jpg", "new.jpg")) {
            WEB.bytes(IMG + name, "image/jpeg", PhotoCheckTest.JPEG);
        }
        WEB.html(IMG + "page-not-image.html", "<html>Сторінка, а не фото</html>");
    }

    /** The real photo check, on the fake web. */
    @TestBean
    PhotoCheck photoCheck;

    static PhotoCheck photoCheck() {
        return new PhotoCheck(WEB.client(), WEB.resolver(), "FULLA-bot/1.0 (+test)");
    }

    /** Each upload from its own address, so the per-IP limit only counts in its own test. */
    private static final AtomicInteger ADDRESS = new AtomicInteger(1);

    @Autowired
    MockMvc mvc;

    @Autowired
    JdbcClient jdbc;

    @Autowired
    ProductService products;

    record Brand(MockHttpSession session, UUID id) {}

    private static final String HEADER = "Артикул*,Назва*,Опис,Категорія*,Ціна (грн)*,Стара ціна (грн),"
        + "Розміри в наявності,Усі розміри,Колір,Посилання*,Фото 1*,Фото 2,Фото 3,Фото 4,Фото 5";

    // ---------- the three sample files ----------

    @Test
    void utf8FileWithCommasBecomesDrafts() throws Exception {
        Brand brand = brand();

        upload(brand, CsvTableTest.fixture("products-utf8-comma.csv"))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.rows").value(3))
            .andExpect(jsonPath("$.created").value(3))
            .andExpect(jsonPath("$.updated").value(0))
            .andExpect(jsonPath("$.unchanged").value(0))
            .andExpect(jsonPath("$.skipped").value(0))
            .andExpect(jsonPath("$.notInFile").value(0))
            .andExpect(jsonPath("$.unpublished").value(0))
            .andExpect(jsonPath("$.photosUnchecked").value(0))
            .andExpect(jsonPath("$.errors", hasSize(0)));

        mvc.perform(get("/api/brand/products").session(brand.session()))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$", hasSize(3)))
            .andExpect(jsonPath("$[*].status", containsInAnyOrder("DRAFT", "DRAFT", "DRAFT")))
            .andExpect(jsonPath("$[*].importSource", containsInAnyOrder("CSV", "CSV", "CSV")))
            .andExpect(jsonPath("$[*].name",
                containsInAnyOrder("Сукня льняна міді", "Сорочка оверсайз", "Штани палаццо")))
            .andExpect(jsonPath("$[?(@.name == 'Сорочка оверсайз')].productUrl")
                .value("https://instagram.com/lileya.brand"))
            .andExpect(jsonPath("$[?(@.name == 'Штани палаццо')].category").value("trousers"))
            // A CSV card is not a site card: no source URL, no hand-edit tracking.
            .andExpect(jsonPath("$[0].sourceUrl").doesNotExist())
            .andExpect(jsonPath("$[0].editedFields").doesNotExist());

        Map<String, Object> dress = row(brand, "LY-001");
        assertThat(dress.get("price_uah")).isEqualTo(2400);
        assertThat(dress.get("old_price_uah")).isEqualTo(2900);
        assertThat(dress.get("photo_url")).isEqualTo(IMG + "dress-1.jpg");
        assertThat(dress.get("extra")).isEqualTo(IMG + "dress-1-back.jpg");
        assertThat(dress.get("description")).isEqualTo("Льон 100%, шиття в Києві.\nДовжина 115 см.");
        assertThat(dress.get("category")).isEqualTo(ProductCategory.DRESSES.key());
        assertThat(dress.get("category_set_manually")).isEqualTo(true);
        assertThat((String) dress.get("sizes")).isEqualTo(
            "[{\"label\": \"XS\", \"available\": false}, {\"label\": \"S\", \"available\": true}, "
                + "{\"label\": \"M\", \"available\": true}, {\"label\": \"L\", \"available\": false}]");
        assertThat((String) dress.get("colors")).contains("бежевий");
        assertThat(dress.get("import_kind")).isEqualTo("csv");
        assertThat(dress.get("source_url")).isNull();
    }

    @Test
    void windows1251FileWithSemicolonsAndSpacedPrices() throws Exception {
        Brand brand = brand();

        upload(brand, CsvTableTest.fixture("products-cp1251-semicolon.csv"))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.created").value(3))
            .andExpect(jsonPath("$.errors", hasSize(0)));

        Map<String, Object> sweater = row(brand, "KR-10");
        assertThat(sweater.get("name")).isEqualTo("Светр в'язаний");
        assertThat(sweater.get("price_uah")).isEqualTo(1200);
        assertThat(sweater.get("category")).isEqualTo("knitwear");
        Map<String, Object> skirt = row(brand, "KR-11");
        assertThat(skirt.get("price_uah")).isEqualTo(1200);
        assertThat(skirt.get("old_price_uah")).isEqualTo(1500);
        Map<String, Object> coat = row(brand, "KR-12");
        assertThat(coat.get("name")).isEqualTo("Пальто «Зима»");
        assertThat(coat.get("price_uah")).isEqualTo(4950);
        assertThat(coat.get("category")).isEqualTo("outerwear");
    }

    @Test
    void rowsWithProblemsAreReportedAndSkippedTheRestIsImported() throws Exception {
        Brand brand = brand();

        upload(brand, CsvTableTest.fixture("products-with-errors.csv"))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.rows").value(9))
            .andExpect(jsonPath("$.created").value(2))
            .andExpect(jsonPath("$.skipped").value(7))
            .andExpect(jsonPath("$.errors", hasSize(8)))
            // «рядок 3: немає ціни» — the row numbers of the spreadsheet (header = 1, blank row 5 counts)
            .andExpect(jsonPath("$.errors[0].row").value(3))
            .andExpect(jsonPath("$.errors[0].column").value("Ціна (грн)"))
            .andExpect(jsonPath("$.errors[0].code").value("NO_PRICE"))
            .andExpect(jsonPath("$.errors[1].row").value(4))
            .andExpect(jsonPath("$.errors[1].code").value("UNKNOWN_CATEGORY"))
            .andExpect(jsonPath("$.errors[2].row").value(6))
            .andExpect(jsonPath("$.errors[2].column").value("Фото 1"))
            .andExpect(jsonPath("$.errors[2].code").value("PHOTO_NOT_IMAGE"))
            .andExpect(jsonPath("$.errors[3].row").value(7))
            .andExpect(jsonPath("$.errors[3].code").value("DUPLICATE_SKU"))
            .andExpect(jsonPath("$.errors[4].row").value(8))
            .andExpect(jsonPath("$.errors[4].code").value("BAD_LINK"))
            .andExpect(jsonPath("$.errors[5].row").value(9))
            .andExpect(jsonPath("$.errors[5].code").value("OLD_PRICE_NOT_HIGHER"))
            .andExpect(jsonPath("$.errors[6].row").value(9))
            .andExpect(jsonPath("$.errors[6].code").value("PHOTO_NOT_HTTPS"))
            .andExpect(jsonPath("$.errors[7].row").value(10))
            .andExpect(jsonPath("$.errors[7].code").value("BAD_PRICE"));

        assertThat(skus(brand)).containsExactlyInAnyOrder("E-1", "E-9");
        // The first row of a repeated «Артикул» wins.
        assertThat(row(brand, "E-1").get("name")).isEqualTo("Футболка базова");
    }

    // ---------- uploading again ----------

    @Test
    void uploadingAgainUpdatesBySkuAndUnpublishesWhatTheFileLeftOut() throws Exception {
        Brand brand = brand();
        giveConsent(brand);
        upload(brand, CsvTableTest.fixture("products-utf8-comma.csv")).andExpect(status().isOk());
        List<String> ids = cardIds(brand);
        publish(brand, ids).andExpect(status().isOk())
            .andExpect(jsonPath("$.publishedIds", hasSize(3)));
        // A hand-made card and a card from the brand's site: the file never touches them.
        UUID handMade = handMadeCard(brand);
        publish(brand, List.of(handMade.toString())).andExpect(status().isOk());
        products.storeBrandImported(new BrandImportedCard(brand.id(), "/p/LY-002", "https://lileya.example/p/LY-002",
            "Сорочка з сайту", 1700, IMG + "shirt-2.webp", "https://lileya.example/p/LY-002", List.of(), List.of(),
            null, null, ProductCategory.SHIRTS, ua.fulla.products.ProductGender.UNISEX), true);
        int photoRequests = WEB.requestedUrls().size();

        // LY-001 at a new price, LY-002 left out, LY-003 as it was.
        String second = HEADER + "\n"
            + "LY-001,Сукня льняна міді,,Сукні,2600,,,,,https://lileya.example/dress-1," + IMG + "dress-1.jpg\n"
            + "LY-003,Штани палаццо,,штани й джинси,2100,,,,,https://t.me/lileya_shop," + IMG + "trousers-3.png\n";
        upload(brand, second.getBytes(StandardCharsets.UTF_8))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.updated").value(1))
            .andExpect(jsonPath("$.unchanged").value(1))
            .andExpect(jsonPath("$.created").value(0))
            .andExpect(jsonPath("$.notInFile").value(1))
            .andExpect(jsonPath("$.unpublished").value(1));
        // Photos the brand's CSV cards already have are not opened again.
        assertThat(WEB.requestedUrls()).hasSize(photoRequests);

        Map<String, Object> dress = row(brand, "LY-001");
        assertThat(dress.get("price_uah")).isEqualTo(2600);
        assertThat(dress.get("status")).as("the file updates a Published card").isEqualTo("published");
        assertThat(dress.get("old_price_uah")).as("the file wins: an empty cell clears it").isNull();
        assertThat(dress.get("extra")).as("no Фото 2 in the file").isEqualTo("");
        Map<String, Object> shirt = row(brand, "LY-002");
        assertThat(shirt.get("status")).isEqualTo("draft");
        assertThat(shirt.get("missing_since")).isNotNull();
        assertThat(jdbc.sql("SELECT status FROM products WHERE id = :id").param("id", handMade)
            .query(String.class).single()).isEqualTo("published");
        assertThat(jdbc.sql("""
                SELECT missing_since IS NULL FROM products
                WHERE brand_id = :b AND import_kind = 'site'
                """).param("b", brand.id()).query(Boolean.class).single()).isTrue();

        // «Немає у файлі» can't be published …
        String shirtId = jdbc.sql("SELECT id::text FROM products WHERE brand_id = :b AND external_id = 'LY-002' "
            + "AND import_kind = 'csv'").param("b", brand.id()).query(String.class).single();
        mvc.perform(post("/api/brand/products/" + shirtId + "/publish").with(csrf()).session(brand.session()))
            .andExpect(status().isConflict())
            .andExpect(jsonPath("$.error.code").value("PRODUCT_NOT_ON_SITE"));
        mvc.perform(get("/api/brand/products").session(brand.session()))
            .andExpect(jsonPath("$[?(@.id == '" + shirtId + "')].notOnSiteSince").isNotEmpty())
            .andExpect(jsonPath("$[?(@.id == '" + shirtId + "')].importSource").value("CSV"));

        // … until a file lists it again: an ordinary Draft (never published by the import).
        upload(brand, CsvTableTest.fixture("products-utf8-comma.csv"))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.updated").value(2))
            .andExpect(jsonPath("$.unchanged").value(1))
            .andExpect(jsonPath("$.notInFile").value(0));
        assertThat(row(brand, "LY-002").get("missing_since")).isNull();
        assertThat(row(brand, "LY-002").get("status")).isEqualTo("draft");
        assertThat(jdbc.sql("SELECT count(*) FROM products WHERE brand_id = :b").param("b", brand.id())
            .query(Integer.class).single()).as("nothing is ever deleted").isEqualTo(5);
    }

    @Test
    void handEditsOfACsvCardAreNotTrackedTheFileWins() throws Exception {
        Brand brand = brand();
        upload(brand, CsvTableTest.fixture("products-utf8-comma.csv")).andExpect(status().isOk());
        String id = jdbc.sql("SELECT id::text FROM products WHERE brand_id = :b AND external_id = 'LY-003'")
            .param("b", brand.id()).query(String.class).single();

        mvc.perform(put("/api/brand/products/" + id).with(csrf()).session(brand.session())
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"name\":\"Штани нові\",\"priceUah\":1999,\"photoUrl\":\"" + IMG + "trousers-3.png\","
                    + "\"photoImageId\":null,\"productUrl\":\"https://t.me/lileya_shop\"}"))
            .andExpect(status().isOk());
        assertThat(row(brand, "LY-003").get("edited")).isEqualTo("");

        upload(brand, CsvTableTest.fixture("products-utf8-comma.csv")).andExpect(status().isOk());
        assertThat(row(brand, "LY-003").get("name")).isEqualTo("Штани палаццо");
        assertThat(row(brand, "LY-003").get("price_uah")).isEqualTo(2100);
    }

    // ---------- the file itself ----------

    @Test
    void missingRequiredColumnsAreReportedAsRowOneAndNothingIsImported() throws Exception {
        Brand brand = brand();

        upload(brand, "Артикул;Назва;Опис\nA-1;Сукня;Опис\n".getBytes(StandardCharsets.UTF_8))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.created").value(0))
            .andExpect(jsonPath("$.skipped").value(1))
            .andExpect(jsonPath("$.errors[*].column",
                containsInAnyOrder("Категорія", "Ціна (грн)", "Посилання", "Фото 1")))
            .andExpect(jsonPath("$.errors[0].row").value(1))
            .andExpect(jsonPath("$.errors[0].code").value("MISSING_COLUMN"));
        assertThat(skus(brand)).isEmpty();
    }

    @Test
    void unusableFilesAreCsvInvalid() throws Exception {
        Brand brand = brand();
        byte[] png = {(byte) 0x89, 'P', 'N', 'G', 0x0D, 0x0A, 0x1A, 0x0A, 0, 0, 0, 0x0D};
        byte[] tooBig = new byte[CsvImportService.MAX_BYTES + 1];
        java.util.Arrays.fill(tooBig, (byte) 'a');
        StringBuilder tooManyRows = new StringBuilder(HEADER).append('\n');
        for (int i = 0; i <= CsvImportService.MAX_ROWS; i++) {
            tooManyRows.append("A-").append(i).append('\n');
        }

        for (byte[] file : List.of(new byte[0], png, tooBig, HEADER.getBytes(StandardCharsets.UTF_8),
                "a,b,c\n1,2,3\n".getBytes(StandardCharsets.UTF_8), "\n\n".getBytes(StandardCharsets.UTF_8),
                tooManyRows.toString().getBytes(StandardCharsets.UTF_8))) {
            upload(brand, file)
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.error.code").value("CSV_INVALID"));
        }
        mvc.perform(multipart("/api/brand/import/csv").with(csrf()).session(brand.session()))
            .andExpect(status().isBadRequest())
            .andExpect(jsonPath("$.error.code").value("CSV_INVALID"));
    }

    // ---------- access ----------

    @Test
    void onlyALoggedInBrandWithTheCsrfTokenMayUpload() throws Exception {
        MockMultipartFile file = file(CsvTableTest.fixture("products-utf8-comma.csv"));
        mvc.perform(multipart("/api/brand/import/csv").file(file).with(csrf()))
            .andExpect(status().isUnauthorized())
            .andExpect(jsonPath("$.error.code").value("UNAUTHENTICATED"));
        mvc.perform(multipart("/api/brand/import/csv").file(file).session(brand().session()))
            .andExpect(status().isForbidden())
            .andExpect(jsonPath("$.error.code").value("FORBIDDEN"));
    }

    @Test
    void tooManyUploadsFromOneAddressAre429() throws Exception {
        Brand brand = brand();
        byte[] empty = new byte[0];
        for (int i = 0; i < 10; i++) {
            upload(brand, empty, "10.20.30.40").andExpect(status().isBadRequest());
        }
        upload(brand, empty, "10.20.30.40")
            .andExpect(status().isTooManyRequests())
            .andExpect(jsonPath("$.error.code").value("TOO_MANY_REQUESTS"));
    }

    @Test
    void schemaKeepsCsvAndSiteCardsApart() throws Exception {
        Brand brand = brand();
        upload(brand, CsvTableTest.fixture("products-utf8-comma.csv")).andExpect(status().isOk());

        assertThatThrownBy(() -> jdbc.sql("UPDATE products SET source_url = 'https://x.example/p' "
                + "WHERE brand_id = :b AND import_kind = 'csv'").param("b", brand.id()).update())
            .as("a CSV card has no source_url").isInstanceOf(DataIntegrityViolationException.class);
        assertThatThrownBy(() -> jdbc.sql("UPDATE products SET import_kind = NULL "
                + "WHERE brand_id = :b AND import_kind = 'csv'").param("b", brand.id()).update())
            .as("an external ID needs an import kind").isInstanceOf(DataIntegrityViolationException.class);
        assertThatThrownBy(() -> jdbc.sql("UPDATE products SET import_kind = 'feed' "
                + "WHERE brand_id = :b AND import_kind = 'csv'").param("b", brand.id()).update())
            .as("products_import_kind_known").isInstanceOf(DataIntegrityViolationException.class);
        assertThatThrownBy(() -> jdbc.sql("UPDATE products SET extra_photo_urls = ARRAY['a','b','c','d','e'] "
                + "WHERE brand_id = :b AND import_kind = 'csv'").param("b", brand.id()).update())
            .as("products_extra_photo_urls_count").isInstanceOf(DataIntegrityViolationException.class);
        // The same «Артикул» as a site card's external ID is another card.
        products.storeBrandImported(new BrandImportedCard(brand.id(), "LY-001", "https://lileya.example/p",
            "З сайту", 1000, IMG + "dress-1.jpg", "https://lileya.example/p", List.of(), List.of(), null, null,
            ProductCategory.DRESSES, ua.fulla.products.ProductGender.WOMEN), true);
        assertThat(jdbc.sql("SELECT count(*) FROM products WHERE brand_id = :b AND external_id = 'LY-001'")
            .param("b", brand.id()).query(Integer.class).single()).isEqualTo(2);
    }

    // ---------- helpers ----------

    private ResultActions upload(Brand brand, byte[] bytes) throws Exception {
        return upload(brand, bytes, "10.0.0." + ADDRESS.getAndIncrement() % 250);
    }

    private ResultActions upload(Brand brand, byte[] bytes, String address) throws Exception {
        return mvc.perform(multipart("/api/brand/import/csv").file(file(bytes)).with(csrf())
            .with(request -> {
                request.setRemoteAddr(address);
                return request;
            })
            .session(brand.session()));
    }

    private static MockMultipartFile file(byte[] bytes) {
        return new MockMultipartFile("file", "products.csv", "text/csv", bytes);
    }

    private Brand brand() throws Exception {
        String suffix = UUID.randomUUID().toString().substring(0, 8);
        var result = mvc.perform(post("/api/brand/register").with(csrf())
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"email\":\"csv-" + suffix + "@example.com\",\"password\":\"secret-123\","
                    + "\"contactName\":\"Olena\",\"name\":\"Lileya " + suffix + "\","
                    + "\"websiteUrl\":\"https://instagram.com/lileya" + suffix + "\"}"))
            .andExpect(status().isCreated())
            .andReturn();
        String brandId = JsonPath.read(result.getResponse().getContentAsString(), "$.brandId");
        return new Brand((MockHttpSession) result.getRequest().getSession(false), UUID.fromString(brandId));
    }

    private void giveConsent(Brand brand) throws Exception {
        String name = jdbc.sql("SELECT name FROM brand_profiles WHERE brand_id = :b").param("b", brand.id())
            .query(String.class).single();
        mvc.perform(put("/api/brand/profile").with(csrf()).session(brand.session())
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"name\":\"" + name + "\",\"websiteUrl\":null,\"feedUrl\":null,"
                    + "\"logoImageId\":null,\"logoUrl\":null,\"consentGiven\":true}"))
            .andExpect(status().isOk());
    }

    private ResultActions publish(Brand brand, List<String> ids) throws Exception {
        return mvc.perform(post("/api/brand/products/publish").with(csrf()).session(brand.session())
            .contentType(MediaType.APPLICATION_JSON)
            .content("{\"ids\":[" + String.join(",", ids.stream().map(id -> "\"" + id + "\"").toList()) + "]}"));
    }

    private UUID handMadeCard(Brand brand) throws Exception {
        var result = mvc.perform(post("/api/brand/products").with(csrf()).session(brand.session())
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"name\":\"Ручна картка\",\"priceUah\":1000,\"photoUrl\":\"" + IMG + "new.jpg\","
                    + "\"photoImageId\":null,\"productUrl\":\"https://lileya.example/hand\"}"))
            .andExpect(status().isCreated())
            .andReturn();
        return UUID.fromString(JsonPath.read(result.getResponse().getContentAsString(), "$.id"));
    }

    private List<String> cardIds(Brand brand) {
        return jdbc.sql("SELECT id::text FROM products WHERE brand_id = :b AND import_kind = 'csv'")
            .param("b", brand.id()).query(String.class).list();
    }

    private List<String> skus(Brand brand) {
        return jdbc.sql("SELECT external_id FROM products WHERE brand_id = :b AND import_kind = 'csv'")
            .param("b", brand.id()).query(String.class).list();
    }

    private Map<String, Object> row(Brand brand, String sku) {
        return jdbc.sql("""
                SELECT name, price_uah, old_price_uah, photo_url, array_to_string(extra_photo_urls, ' ') AS extra,
                       description, category, category_set_manually, sizes::text AS sizes, colors::text AS colors,
                       import_kind, source_url, status, missing_since,
                       array_to_string(edited_fields, ',') AS edited
                FROM products WHERE brand_id = :b AND import_kind = 'csv' AND external_id = :sku
                """)
            .param("b", brand.id())
            .param("sku", sku)
            .query()
            .singleRow();
    }
}
