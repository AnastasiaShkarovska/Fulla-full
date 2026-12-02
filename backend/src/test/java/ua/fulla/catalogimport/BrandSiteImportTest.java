package ua.fulla.catalogimport;

import static io.zonky.test.db.AutoConfigureEmbeddedDatabase.DatabaseProvider.ZONKY;
import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.hamcrest.Matchers.containsInAnyOrder;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.csrf;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.jayway.jsonpath.JsonPath;
import io.zonky.test.db.AutoConfigureEmbeddedDatabase;
import java.time.Duration;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.UUID;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.http.MediaType;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.mock.web.MockHttpSession;
import org.springframework.test.context.bean.override.convention.TestBean;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.ResultActions;
import ua.fulla.products.ProductColor;
import ua.fulla.products.ProductSize;

/**
 * Brand site import (ADR-0017) end to end on embedded Postgres: ownership verification, the
 * import endpoints, storing and re-importing, hand edits, hiding, the frequency limit and bulk
 * publishing. The sites live in a {@link FakeWeb}; every test uses its own domain.
 */
@SpringBootTest
@AutoConfigureMockMvc
@AutoConfigureEmbeddedDatabase(provider = ZONKY)
class BrandSiteImportTest {

    static final FakeWeb WEB = new FakeWeb();

    /** The real factory, but on the fake web and without pauses. */
    @TestBean
    SiteFetcherFactory siteFetcherFactory;

    static SiteFetcherFactory siteFetcherFactory() {
        return new SiteFetcherFactory(WEB.client(), WEB.resolver(), Duration.ZERO, "FULLA-bot/1.0 (+test)");
    }

    @Autowired
    MockMvc mvc;

    @Autowired
    JdbcClient jdbc;

    @Autowired
    BrandImportService imports;

    record Brand(MockHttpSession session, UUID id, String domain) {}

    // ---------- 1. ownership ----------

    @Test
    void metaTagOnTheHomePageVerifiesTheSite() throws Exception {
        Brand brand = brand("owner@gmail.com");
        WEB.html("https://" + brand.domain() + "/",
            "<html><head><meta name=\"fulla-verification\" content=\"" + token(brand) + "\"></head></html>");

        verify(brand).andExpect(status().isOk())
            .andExpect(jsonPath("$.method").value("META_TAG"))
            .andExpect(jsonPath("$.siteDomain").value(brand.domain()))
            .andExpect(jsonPath("$.siteVerifiedAt").isString());

        mvc.perform(get("/api/brand/profile").session(brand.session()))
            .andExpect(jsonPath("$.siteDomain").value(brand.domain()))
            .andExpect(jsonPath("$.siteVerifiedAt").isString());
    }

    @Test
    void verificationFileVerifiesTheSite() throws Exception {
        Brand brand = brand("owner@ukr.net");
        WEB.page("https://" + brand.domain() + "/fulla-verification.txt", "text/plain", token(brand) + "\n");

        verify(brand).andExpect(status().isOk()).andExpect(jsonPath("$.method").value("FILE"));
    }

    @Test
    void emailOnTheSiteDomainVerifiesWithoutAnyRequest() throws Exception {
        String domain = newDomain();
        Brand brand = brand("info@" + domain, domain);

        verify(brand).andExpect(status().isOk()).andExpect(jsonPath("$.method").value("EMAIL_DOMAIN"));
        assertThat(WEB.requestedUrls()).noneMatch(url -> url.contains(domain));
    }

    @Test
    void publicMailServiceDoesNotVerify() throws Exception {
        Brand brand = brand("owner@gmail.com");
        WEB.html("https://" + brand.domain() + "/", "<html><head></head></html>");

        expectError(verify(brand), 409, "SITE_VERIFICATION_FAILED");
        // The token of another brand doesn't verify either.
        WEB.html("https://" + brand.domain() + "/",
            "<meta name=\"fulla-verification\" content=\"" + "0".repeat(32) + "\">");
        expectError(verify(brand), 409, "SITE_VERIFICATION_FAILED");
        assertThat(isVerified(brand)).isFalse();
    }

    @Test
    void unreachableSiteIsSiteUnreachable() throws Exception {
        Brand brand = brand("owner@gmail.com");
        WEB.status("https://" + brand.domain() + "/robots.txt", 503);

        expectError(verify(brand), 502, "SITE_UNREACHABLE");
    }

    @Test
    void siteOnAPrivateAddressIsNeverContacted() throws Exception {
        Brand brand = brand("owner@gmail.com");
        WEB.dns(brand.domain(), "127.0.0.1");

        expectError(verify(brand), 502, "SITE_UNREACHABLE");
        assertThat(WEB.requestedUrls()).noneMatch(url -> url.contains(brand.domain()));
    }

    @Test
    void websiteOnAnotherDomainClearsTheVerification() throws Exception {
        String domain = newDomain();
        Brand brand = brand("info@" + domain, domain);
        verify(brand).andExpect(status().isOk());

        // Another path on the same domain keeps it.
        saveProfile(brand, "https://www." + domain + "/uk", null, false).andExpect(status().isOk());
        assertThat(isVerified(brand)).isTrue();

        saveProfile(brand, "https://" + newDomain(), null, false)
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.siteDomain").doesNotExist());
        assertThat(isVerified(brand)).isFalse();
        expectError(postAs(brand, "/api/brand/import"), 403, "SITE_NOT_VERIFIED");
    }

    @Test
    void feedUrlMustBeOnTheWebsiteDomain() throws Exception {
        String domain = newDomain();
        Brand brand = brand("info@" + domain, domain);

        saveProfile(brand, "https://" + domain, "https://feeds." + domain + "/google.xml", false)
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.feedUrl").value("https://feeds." + domain + "/google.xml"));
        expectError(saveProfile(brand, "https://" + domain, "https://other.ua/feed.xml", false), 400, "PROFILE_INVALID")
            .andExpect(jsonPath("$.error.fields.feedUrl").value("PROFILE_INVALID"));
        expectError(saveProfile(brand, "https://" + domain, "http://" + domain + "/feed.xml", false), 400,
            "PROFILE_INVALID");
    }

    @Test
    void verifyWithoutAWebsiteIsSiteNotSet() throws Exception {
        Brand brand = brand("owner@gmail.com");
        saveProfile(brand, null, null, false).andExpect(status().isOk());

        expectError(verify(brand), 409, "SITE_NOT_SET");
    }

    // ---------- 2. the import endpoints ----------

    @Test
    void importWithoutVerificationIsRefused() throws Exception {
        Brand brand = brand("owner@gmail.com");

        expectError(postAs(brand, "/api/brand/import"), 403, "SITE_NOT_VERIFIED");
        mvc.perform(get("/api/brand/import/status").session(brand.session()))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.status").value("IDLE"))
            // Without the dev setting the ownership check is required (the safe default).
            .andExpect(jsonPath("$.verificationRequired").value(true))
            .andExpect(jsonPath("$.demoMode").value(false));
        assertThat(WEB.requestedUrls()).noneMatch(url -> url.contains(brand.domain()));
    }

    @Test
    void importRunsInTheBackgroundAndCreatesDrafts() throws Exception {
        Brand brand = verifiedBrand();
        WEB.fixture("https://" + brand.domain() + "/products.json?limit=250", "application/json",
            "shopify-products.json");

        postAs(brand, "/api/brand/import").andExpect(status().isAccepted())
            .andExpect(jsonPath("$.status").value("RUNNING"))
            .andExpect(jsonPath("$.nextAllowedAt").isString());

        waitForImport(brand)
            .andExpect(jsonPath("$.status").value("DONE"))
            .andExpect(jsonPath("$.method").value("SHOPIFY"))
            .andExpect(jsonPath("$.found").value(3))
            .andExpect(jsonPath("$.created").value(1))
            .andExpect(jsonPath("$.updated").value(0))
            .andExpect(jsonPath("$.skipped").value(2)) // the gift card and the sold-out hoodie
            .andExpect(jsonPath("$.errorCode").doesNotExist())
            .andExpect(jsonPath("$.lastSuccessAt").isString())
            .andExpect(jsonPath("$.lastSyncedAt").isString());

        mvc.perform(get("/api/brand/products").session(brand.session()))
            .andExpect(jsonPath("$.length()").value(1))
            .andExpect(jsonPath("$[0].name").value("Сукня-сорочка з льону"))
            .andExpect(jsonPath("$[0].status").value("DRAFT"))
            .andExpect(jsonPath("$[0].priceUah").value(3100))
            .andExpect(jsonPath("$[0].sourceUrl").value("https://" + brand.domain() + "/products.json?limit=250"));
        assertThat(WEB.requests()).filteredOn(r -> r.uri().getHost().endsWith(brand.domain()))
            .allSatisfy(r -> assertThat(r.headers().firstValue("User-Agent")).hasValue("FULLA-bot/1.0 (+test)"));

        // At most one import per 10 minutes.
        expectError(postAs(brand, "/api/brand/import"), 429, "IMPORT_TOO_FREQUENT");
    }

    @Test
    void siteWithoutProductsEndsWithNoProductsFound() throws Exception {
        Brand brand = verifiedBrand();

        postAs(brand, "/api/brand/import").andExpect(status().isAccepted());

        waitForImport(brand)
            .andExpect(jsonPath("$.status").value("FAILED"))
            .andExpect(jsonPath("$.errorCode").value("NO_PRODUCTS_FOUND"));
    }

    @Test
    void unreachableSiteEndsWithSiteUnreachable() throws Exception {
        Brand brand = verifiedBrand();
        WEB.status("https://" + brand.domain() + "/robots.txt", 500);

        postAs(brand, "/api/brand/import").andExpect(status().isAccepted());

        waitForImport(brand).andExpect(jsonPath("$.errorCode").value("SITE_UNREACHABLE"));
    }

    @Test
    void ofTwoClaimsOnlyOneStartsARun() throws Exception {
        Brand brand = verifiedBrand();
        BrandImportRepository repository = new BrandImportRepository(jdbc);

        assertThat(repository.claim(brand.id(), Duration.ofMinutes(10), Duration.ofHours(1))).isTrue();
        assertThat(repository.claim(brand.id(), Duration.ofMinutes(10), Duration.ofHours(1))).isFalse();
    }

    // ---------- 2b. the brand's feed: whole, with a report (ADR-0017, addendum 2026-12-02) ----------

    /** A Google Merchant feed of {@code count} dresses in stock, each in sizes S and M. */
    private static String bigFeed(String domain, int count) {
        StringBuilder items = new StringBuilder();
        for (int i = 1; i <= count; i++) {
            for (String size : new String[] {"S", "M"}) {
                items.append("""
                    <item><g:id>D%1$d-%2$s</g:id><g:item_group_id>D%1$d</g:item_group_id>
                    <g:title>Сукня лляна %1$d</g:title><g:link>https://%3$s/p/dress-%1$d</g:link>
                    <g:image_link>https://%3$s/img/%1$d.jpg</g:image_link>
                    <g:availability>in_stock</g:availability><g:price>2400 UAH</g:price>
                    <g:size>%2$s</g:size></item>
                    """.formatted(i, size, domain));
            }
        }
        return "<rss xmlns:g=\"http://base.google.com/ns/1.0\" version=\"2.0\"><channel>" + items + "</channel></rss>";
    }

    private ResultActions waitForLongImport(Brand brand) throws Exception {
        for (int i = 0; i < 1200; i++) {
            String json = mvc.perform(get("/api/brand/import/status").session(brand.session()))
                .andReturn().getResponse().getContentAsString();
            if (!"RUNNING".equals(JsonPath.read(json, "$.status"))) {
                break;
            }
            Thread.sleep(100);
        }
        return mvc.perform(get("/api/brand/import/status").session(brand.session())).andExpect(status().isOk());
    }

    @Test
    void aFeedOf3000ProductsIsImportedWhole() throws Exception {
        Brand brand = verifiedBrand();
        String feed = "https://" + brand.domain() + "/google.xml";
        WEB.page(feed, "application/xml", bigFeed(brand.domain(), 3000));
        saveProfile(brand, "https://" + brand.domain(), feed, false).andExpect(status().isOk());

        postAs(brand, "/api/brand/import").andExpect(status().isAccepted());

        waitForLongImport(brand)
            .andExpect(jsonPath("$.status").value("DONE"))
            .andExpect(jsonPath("$.method").value("FEED"))
            .andExpect(jsonPath("$.total").value(3000))
            .andExpect(jsonPath("$.imported").value(3000))
            .andExpect(jsonPath("$.created").value(3000))
            .andExpect(jsonPath("$.skippedBy.notClothing").value(0))
            .andExpect(jsonPath("$.skippedBy.other").value(0));
        assertThat(jdbc.sql("SELECT count(*) FROM products WHERE brand_id = :b AND status = 'draft'")
            .param("b", brand.id()).query(Integer.class).single()).as("every product, as Drafts").isEqualTo(3000);
        assertThat(WEB.requestedUrls()).filteredOn(u -> u.equals(feed)).as("one request for the whole feed")
            .hasSize(1);
    }

    @Test
    void theReportCountsEveryReasonAProductWasNotImported() throws Exception {
        Brand brand = verifiedBrand();
        String d = brand.domain();
        String feed = "https://" + d + "/google.xml";
        String item = """
            <item><g:id>%1$s</g:id><g:title>%2$s</g:title><g:link>https://%5$s/p/%1$s</g:link>
            <g:image_link>%3$s</g:image_link><g:availability>%6$s</g:availability>
            <g:price>%4$s</g:price><g:size>M</g:size></item>
            """;
        String items = String.join("",
            item.formatted("ok1", "Сукня міді", "https://" + d + "/1.jpg", "2400 UAH", d, "in_stock"),
            item.formatted("ok2", "Сорочка лляна", "https://" + d + "/2.jpg", "1800 UAH", d, "in_stock"),
            item.formatted("bag", "Сумка шкіряна", "https://" + d + "/3.jpg", "3000 UAH", d, "in_stock"),
            item.formatted("mug", "Чашка з лого", "https://" + d + "/4.jpg", "300 UAH", d, "in_stock"),
            item.formatted("usd", "Сукня вечірня", "https://" + d + "/5.jpg", "120 USD", d, "in_stock"),
            item.formatted("nophoto", "Спідниця міді", "http://" + d + "/6.jpg", "1900 UAH", d, "in_stock"),
            item.formatted("sold", "Жакет вовняний", "https://" + d + "/7.jpg", "4200 UAH", d, "out_of_stock"),
            item.formatted("noprice", "Штани палаццо", "https://" + d + "/8.jpg", "", d, "in_stock"));
        WEB.page(feed, "application/xml",
            "<rss xmlns:g=\"http://base.google.com/ns/1.0\"><channel>" + items + "</channel></rss>");
        saveProfile(brand, "https://" + d, feed, false).andExpect(status().isOk());

        postAs(brand, "/api/brand/import").andExpect(status().isAccepted());

        waitForImport(brand)
            .andExpect(jsonPath("$.status").value("DONE"))
            .andExpect(jsonPath("$.total").value(8))
            .andExpect(jsonPath("$.imported").value(2))
            .andExpect(jsonPath("$.skippedBy.notClothing").value(2))
            .andExpect(jsonPath("$.skippedBy.soldOut").value(1))
            .andExpect(jsonPath("$.skippedBy.notUah").value(1))
            .andExpect(jsonPath("$.skippedBy.noPhoto").value(1))
            .andExpect(jsonPath("$.skippedBy.other").value(1));

        // The same feed again: nothing new, the two cards are still «imported».
        jdbc.sql("UPDATE brand_imports SET started_at = now() - interval '1 hour' WHERE brand_id = :b")
            .param("b", brand.id()).update();
        postAs(brand, "/api/brand/import").andExpect(status().isAccepted());
        waitForImport(brand)
            .andExpect(jsonPath("$.imported").value(2))
            .andExpect(jsonPath("$.created").value(0));
    }

    @Test
    void aRozetkaPromYmlFeedIsImportedWithItsFormatAndReport() throws Exception {
        // ADR-0017, addendum 2026-12-02 (2): <yml_catalog> is read like a Google feed; the method
        // is YML, the report counts its products and the reasons some were not imported.
        Brand brand = verifiedBrand();
        String d = brand.domain();
        String feed = "https://" + d + "/rozetka.xml";
        String offer = """
            <offer id="%1$s"%2$s available="%3$s"><url>https://%4$s/p/%1$s</url><price>%5$s</price>
            <currencyId>%6$s</currencyId><categoryId>%7$s</categoryId><picture>https://%4$s/%1$s.jpg</picture>
            <name_ua>%8$s</name_ua><param name="Розмір">%9$s</param></offer>
            """;
        WEB.page(feed, "application/xml", """
            <?xml version="1.0" encoding="UTF-8"?>
            <yml_catalog date="2026-12-02 10:00"><shop>
            <currencies><currency id="UAH" rate="1"/><currency id="USD" rate="41"/></currencies>
            <categories><category id="1">Жінкам</category><category id="2" parentId="1">Сукні</category>
            <category id="3" parentId="1">Аксесуари</category></categories>
            <offers>""" + String.join("",
                offer.formatted("d1-s", " group_id=\"d1\"", "true", d, "2400", "UAH", "2", "Сукня лляна", "S"),
                offer.formatted("d1-m", " group_id=\"d1\"", "false", d, "2400", "UAH", "2", "Сукня лляна", "M"),
                offer.formatted("bag", "", "true", d, "1800", "UAH", "3", "Сумка шкіряна", "One size"),
                offer.formatted("usd", "", "true", d, "120", "USD", "2", "Сукня вечірня", "M"))
            + "</offers></shop></yml_catalog>");
        // The site has a Shopify catalogue too: the feed is what is read.
        WEB.fixture("https://" + d + "/products.json?limit=250", "application/json", "shopify-products.json");
        saveProfile(brand, "https://" + d, feed, false).andExpect(status().isOk());

        postAs(brand, "/api/brand/import").andExpect(status().isAccepted());

        waitForImport(brand)
            .andExpect(jsonPath("$.status").value("DONE"))
            .andExpect(jsonPath("$.method").value("YML"))
            .andExpect(jsonPath("$.total").value(3))
            .andExpect(jsonPath("$.imported").value(1))
            .andExpect(jsonPath("$.skippedBy.notClothing").value(1))
            .andExpect(jsonPath("$.skippedBy.notUah").value(1));
        mvc.perform(get("/api/brand/products").session(brand.session()))
            .andExpect(jsonPath("$.length()").value(1))
            .andExpect(jsonPath("$[0].name").value("Сукня лляна"))
            .andExpect(jsonPath("$[0].priceUah").value(2400));
    }

    @Test
    void anXmlThatIsNeitherGoogleNorYmlIsStillUnsupported() throws Exception {
        Brand brand = verifiedBrand();
        String feed = "https://" + brand.domain() + "/catalog.xml";
        WEB.page(feed, "application/xml", "<?xml version=\"1.0\"?><catalog><product id=\"1\"/></catalog>");
        saveProfile(brand, "https://" + brand.domain(), feed, false).andExpect(status().isOk());

        postAs(brand, "/api/brand/import").andExpect(status().isAccepted());

        waitForImport(brand)
            .andExpect(jsonPath("$.status").value("FAILED"))
            .andExpect(jsonPath("$.errorCode").value("FEED_FORMAT_UNSUPPORTED"));
    }

    @Test
    void aCsvFeedIsUnsupportedToo() throws Exception {
        Brand brand = verifiedBrand();
        String feed = "https://" + brand.domain() + "/products.csv";
        WEB.page(feed, "text/csv", "id,title,price\n1,Сукня,2400\n");
        saveProfile(brand, "https://" + brand.domain(), feed, false).andExpect(status().isOk());

        postAs(brand, "/api/brand/import").andExpect(status().isAccepted());

        waitForImport(brand).andExpect(jsonPath("$.errorCode").value("FEED_FORMAT_UNSUPPORTED"));
    }

    // ---------- 3. storing and re-importing ----------

    @Test
    void reimportUpdatesWithoutDuplicates() throws Exception {
        Brand brand = brand("owner@gmail.com");

        var first = imports.apply(brand.id(), complete(item("/p/dress", "Сукня", 2400, true)));
        var second = imports.apply(brand.id(), complete(item("/p/dress", "Сукня", 2200, true)));
        var third = imports.apply(brand.id(), complete(item("/p/dress", "Сукня", 2200, true)));

        assertThat(first.created()).isEqualTo(1);
        assertThat(second.created()).isZero();
        assertThat(second.updated()).isEqualTo(1);
        assertThat(third.updated()).as("nothing changed").isZero();
        List<Map<String, Object>> rows = rows(brand);
        assertThat(rows).hasSize(1);
        assertThat(rows.get(0).get("price_uah")).isEqualTo(2200);
        assertThat(rows.get(0).get("status")).isEqualTo("draft");
        assertThat(rows.get(0).get("source_url")).isEqualTo("https://" + brand.domain() + "/p/dress");
    }

    @Test
    void handEditedFieldsAreNotOverwritten() throws Exception {
        Brand brand = brand("owner@gmail.com");
        imports.apply(brand.id(), complete(item("/p/dress", "Сукня з сайту", 2400, true)));
        String id = rows(brand).get(0).get("id").toString();

        mvc.perform(put("/api/brand/products/" + id).with(csrf()).session(brand.session())
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"name\":\"Моя назва\",\"priceUah\":2000,\"photoImageId\":null,"
                    + "\"photoUrl\":\"https://cdn.example.com/p/dress.jpg\","
                    + "\"productUrl\":\"https://" + brand.domain() + "/p/dress\"}"))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.name").value("Моя назва"))
            .andExpect(jsonPath("$.editedFields").value(containsInAnyOrder("name", "priceUah")));
        // A hand-made card has neither sourceUrl nor editedFields.
        String handMade = createCard(brand);
        mvc.perform(get("/api/brand/products").session(brand.session()))
            .andExpect(jsonPath("$[?(@.id == '" + handMade + "')].editedFields").isEmpty())
            .andExpect(jsonPath("$[?(@.id == '" + id + "')].sourceUrl").isNotEmpty());

        var counts = imports.apply(brand.id(), complete(new ImportedItem("/p/dress", "x", "Нова назва з сайту", 2600,
            "https://cdn.example.com/new.jpg", "https://" + brand.domain() + "/p/dress", true,
            List.of(new ProductSize("S", false)), List.of(new ProductColor("чорний", "#1A1A1A")), "Льон", "Опис")));

        assertThat(counts.updated()).isEqualTo(1);
        Map<String, Object> row = rows(brand).get(0);
        assertThat(row.get("name")).isEqualTo("Моя назва");
        assertThat(row.get("price_uah")).isEqualTo(2000);
        assertThat(row.get("photo_url")).as("the photo was not edited").isEqualTo("https://cdn.example.com/new.jpg");
        assertThat(row.get("material")).isEqualTo("Льон");
        assertThat(row.get("sizes").toString()).contains("\"available\": false");
        assertThat(row.get("edited_fields").toString()).contains("name").contains("price_uah")
            .doesNotContain("photo").doesNotContain("product_url");
    }

    @Test
    void itemsGoneFromACompleteListingAreHiddenNotDeleted() throws Exception {
        Brand brand = brand("owner@gmail.com");
        saveProfile(brand, "https://" + brand.domain(), null, true).andExpect(status().isOk());
        imports.apply(brand.id(), complete(item("/p/a", "Сукня А", 1000, true), item("/p/b", "Сукня Б", 1000, true)));
        publishAll(brand).andExpect(jsonPath("$.publishedIds.length()").value(2));

        // An incomplete run hides nothing.
        imports.apply(brand.id(), new ImportBatch(List.of(item("/p/a", "Сукня А", 1000, true)), false,
            Set.of("/p/a"), "sitemap", null, 0));
        assertThat(statuses(brand)).containsEntry("/p/b", "published");

        var counts = imports.apply(brand.id(), complete(item("/p/a", "Сукня А", 1000, true)));

        assertThat(counts.hidden()).isEqualTo(1);
        assertThat(statuses(brand)).containsEntry("/p/a", "published").containsEntry("/p/b", "draft");
    }

    @Test
    void soldOutItemsAreHiddenAndNewSoldOutItemsAreNotAdded() throws Exception {
        Brand brand = brand("owner@gmail.com");
        saveProfile(brand, "https://" + brand.domain(), null, true).andExpect(status().isOk());
        imports.apply(brand.id(), complete(item("/p/a", "Сукня А", 1000, true)));
        publishAll(brand);

        var counts = imports.apply(brand.id(), complete(item("/p/a", "Сукня А", 1000, false),
            item("/p/new", "Сукня нова", 1000, false)));

        assertThat(counts.hidden()).isEqualTo(1);
        assertThat(counts.skipped()).isEqualTo(1);
        assertThat(statuses(brand)).containsOnly(Map.entry("/p/a", "draft"));
    }

    @Test
    void handMadeCardsAreNeverTouchedByTheImport() throws Exception {
        Brand brand = brand("owner@gmail.com");
        saveProfile(brand, "https://" + brand.domain(), null, true).andExpect(status().isOk());
        String handMade = createCard(brand);
        postAs(brand, "/api/brand/products/" + handMade + "/publish").andExpect(status().isOk());

        imports.apply(brand.id(), complete(item("/p/a", "Сукня А", 1000, true)));

        assertThat(jdbc.sql("SELECT status FROM products WHERE id = :id").param("id", UUID.fromString(handMade))
            .query(String.class).single()).isEqualTo("published");
    }

    // ---------- 4. publishing ----------

    @Test
    void bulkPublishNeedsConsentLikeOneCard() throws Exception {
        Brand brand = brand("owner@gmail.com");
        imports.apply(brand.id(), complete(item("/p/a", "Сукня А", 1000, true)));

        expectError(publishAll(brand), 409, "CONSENT_REQUIRED");
        assertThat(statuses(brand)).containsOnly(Map.entry("/p/a", "draft"));
    }

    @Test
    void bulkPublishPublishesOwnDraftsAndSkipsTheRest() throws Exception {
        Brand brand = brand("owner@gmail.com");
        Brand other = brand("other@gmail.com");
        saveProfile(brand, "https://" + brand.domain(), null, true).andExpect(status().isOk());
        imports.apply(brand.id(), complete(item("/p/a", "Сукня А", 1000, true)));
        String own = rows(brand).get(0).get("id").toString();
        String foreign = createCard(other);

        mvc.perform(post("/api/brand/products/publish").with(csrf()).session(brand.session())
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"ids\":[\"" + own + "\",\"" + foreign + "\"]}"))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.publishedIds[0]").value(own))
            .andExpect(jsonPath("$.skippedIds[0]").value(foreign));

        expectError(mvc.perform(post("/api/brand/products/publish").with(csrf()).session(brand.session())
            .contentType(MediaType.APPLICATION_JSON).content("{\"ids\":[]}")), 400, "VALIDATION_FAILED");
        // A published card is read-only for the brand.
        expectError(mvc.perform(put("/api/brand/products/" + own).with(csrf()).session(brand.session())
            .contentType(MediaType.APPLICATION_JSON)
            .content("{\"name\":\"Нова\",\"priceUah\":1,\"photoImageId\":null,\"photoUrl\":\"https://cdn.example.com/a.jpg\","
                + "\"productUrl\":\"https://brand.example.com/a\"}")), 409, "CARD_NOT_EDITABLE");
    }

    // ---------- 5. sync: «Немає на сайті» (ADR-0017, revised 2026-12-01) ----------

    @Test
    void syncAddsNewItemsAsDraftsAndUpdatesThePrice() throws Exception {
        Brand brand = brand("owner@gmail.com");
        saveProfile(brand, "https://" + brand.domain(), null, true).andExpect(status().isOk());
        imports.apply(brand.id(), complete(item("/p/a", "Сукня А", 1000, true)));
        publishAll(brand);

        var counts = imports.apply(brand.id(), complete(item("/p/a", "Сукня А", 1200, true),
            item("/p/new", "Нова сукня", 900, true)));

        assertThat(counts.created()).isEqualTo(1);
        assertThat(counts.updated()).isEqualTo(1);
        assertThat(statuses(brand)).containsEntry("/p/a", "published").containsEntry("/p/new", "draft");
        assertThat(rows(brand).get(0).get("price_uah")).as("/p/a, a published card too").isEqualTo(1200);
    }

    @Test
    void itemGoneFromACompleteListingIsNotOnSiteUnpublishedAndCannotBePublished() throws Exception {
        Brand brand = brand("owner@gmail.com");
        saveProfile(brand, "https://" + brand.domain(), null, true).andExpect(status().isOk());
        imports.apply(brand.id(), complete(item("/p/a", "Сукня А", 1000, true), item("/p/b", "Сукня Б", 1000, true)));
        publishAll(brand).andExpect(jsonPath("$.publishedIds.length()").value(2));
        String gone = idOf(brand, "/p/b");

        var counts = imports.apply(brand.id(), complete(item("/p/a", "Сукня А", 1000, true)));

        assertThat(counts.hidden()).as("was published").isEqualTo(1);
        assertThat(statuses(brand)).containsEntry("/p/b", "draft");
        assertThat(missingSince(gone)).isNotNull();
        // the cabinet: at the end of the list, with notOnSiteSince; the listed card has none
        mvc.perform(get("/api/brand/products").session(brand.session()))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$[-1].id").value(gone))
            .andExpect(jsonPath("$[-1].status").value("DRAFT"))
            .andExpect(jsonPath("$[-1].notOnSiteSince").isString())
            .andExpect(jsonPath("$[0].notOnSiteSince").doesNotExist());
        // the buyers: not in the feed
        mvc.perform(get("/api/feed?limit=1000"))
            .andExpect(jsonPath("$.items[?(@.id == '" + gone + "')]").isEmpty());
        // publishing it is refused, one card or many
        expectError(postAs(brand, "/api/brand/products/" + gone + "/publish"), 409, "PRODUCT_NOT_ON_SITE");
        mvc.perform(post("/api/brand/products/publish").with(csrf()).session(brand.session())
                .contentType(MediaType.APPLICATION_JSON).content("{\"ids\":[\"" + gone + "\"]}"))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.publishedIds").isEmpty())
            .andExpect(jsonPath("$.skippedIds[0]").value(gone));
        assertThat(statuses(brand)).containsEntry("/p/b", "draft");
        // a second complete run without it changes nothing more
        assertThat(imports.apply(brand.id(), complete(item("/p/a", "Сукня А", 1000, true))).hidden()).isZero();
    }

    @Test
    void itemBackOnTheSiteIsADraftAgainNotPublished() throws Exception {
        Brand brand = brand("owner@gmail.com");
        saveProfile(brand, "https://" + brand.domain(), null, true).andExpect(status().isOk());
        imports.apply(brand.id(), complete(item("/p/a", "Сукня А", 1000, true), item("/p/b", "Сукня Б", 1000, true)));
        publishAll(brand);
        imports.apply(brand.id(), complete(item("/p/a", "Сукня А", 1000, true)));
        String back = idOf(brand, "/p/b");
        postAs(brand, "/api/brand/products/" + back + "/remove-from-list").andExpect(status().isNoContent());

        var counts = imports.apply(brand.id(), complete(item("/p/a", "Сукня А", 1000, true),
            item("/p/b", "Сукня Б", 1000, true)));

        assertThat(counts.updated()).isEqualTo(1);
        assertThat(counts.created()).isZero();
        assertThat(missingSince(back)).isNull();
        assertThat(statuses(brand)).containsEntry("/p/b", "draft");
        // back in the list (also after «Прибрати зі списку»), and it can be published again
        mvc.perform(get("/api/brand/products").session(brand.session()))
            .andExpect(jsonPath("$[?(@.id == '" + back + "')].notOnSiteSince").isEmpty())
            .andExpect(jsonPath("$.length()").value(2));
        postAs(brand, "/api/brand/products/" + back + "/publish").andExpect(status().isOk());
    }

    @Test
    void anIncompleteRunMarksNothingAsNotOnSite() throws Exception {
        Brand brand = brand("owner@gmail.com");
        saveProfile(brand, "https://" + brand.domain(), null, true).andExpect(status().isOk());
        imports.apply(brand.id(), complete(item("/p/a", "Сукня А", 1000, true), item("/p/b", "Сукня Б", 1000, true)));
        publishAll(brand);

        var counts = imports.apply(brand.id(), new ImportBatch(List.of(item("/p/a", "Сукня А", 1000, true)), false,
            Set.of("/p/a"), "sitemap", null, 0));

        assertThat(counts.hidden()).isZero();
        assertThat(missingSince(idOf(brand, "/p/b"))).isNull();
        assertThat(statuses(brand)).containsEntry("/p/b", "published");
    }

    @Test
    void handEditsSurviveTheSyncWhileTheSiteChanges() throws Exception {
        Brand brand = brand("owner@gmail.com");
        imports.apply(brand.id(), complete(item("/p/a", "Сукня А", 1000, true)));
        String id = idOf(brand, "/p/a");
        mvc.perform(put("/api/brand/products/" + id).with(csrf()).session(brand.session())
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"name\":\"Сукня А\",\"priceUah\":800,\"photoImageId\":null,"
                    + "\"photoUrl\":\"https://cdn.example.com/p/a.jpg\","
                    + "\"productUrl\":\"https://" + brand.domain() + "/p/a\"}"))
            .andExpect(status().isOk());

        imports.apply(brand.id(), complete(item("/p/a", "Сукня А нова", 1500, true)));

        Map<String, Object> row = rows(brand).get(0);
        assertThat(row.get("price_uah")).as("edited by hand").isEqualTo(800);
        assertThat(row.get("name")).as("not edited: follows the site").isEqualTo("Сукня А нова");
    }

    @Test
    void notOnSiteCardsLeaveTheCabinetListWhenRemovedOrAfter30Days() throws Exception {
        Brand brand = brand("owner@gmail.com");
        imports.apply(brand.id(), complete(item("/p/a", "Сукня А", 1000, true), item("/p/b", "Сукня Б", 1000, true),
            item("/p/c", "Сукня В", 1000, true)));
        imports.apply(brand.id(), complete(item("/p/a", "Сукня А", 1000, true)));
        String removed = idOf(brand, "/p/b");
        String old = idOf(brand, "/p/c");

        // a card the site still lists can't be removed; another brand's card is unknown
        expectError(postAs(brand, "/api/brand/products/" + idOf(brand, "/p/a") + "/remove-from-list"),
            409, "INVALID_STATE");
        Brand other = brand("other@gmail.com");
        expectError(postAs(other, "/api/brand/products/" + removed + "/remove-from-list"), 404, "NOT_FOUND");

        postAs(brand, "/api/brand/products/" + removed + "/remove-from-list").andExpect(status().isNoContent());
        postAs(brand, "/api/brand/products/" + removed + "/remove-from-list").andExpect(status().isNoContent());
        jdbc.sql("UPDATE products SET missing_since = now() - interval '31 days' WHERE id = :id")
            .param("id", UUID.fromString(old)).update();

        mvc.perform(get("/api/brand/products").session(brand.session()))
            .andExpect(jsonPath("$.length()").value(1))
            .andExpect(jsonPath("$[0].id").value(idOf(brand, "/p/a")));
        assertThat(rows(brand)).as("nothing is deleted").hasSize(3);
    }

    @Test
    void theDatabaseRefusesAPublishedNotOnSiteCard() throws Exception {
        Brand brand = brand("owner@gmail.com");
        imports.apply(brand.id(), complete(item("/p/a", "Сукня А", 1000, true), item("/p/b", "Сукня Б", 1000, true)));
        imports.apply(brand.id(), complete(item("/p/a", "Сукня А", 1000, true)));

        assertThatThrownBy(() -> jdbc.sql("UPDATE products SET status = 'published', published_at = now() WHERE id = :id")
                .param("id", UUID.fromString(idOf(brand, "/p/b"))).update())
            .isInstanceOf(org.springframework.dao.DataIntegrityViolationException.class)
            .hasMessageContaining("products_missing_is_draft");
    }

    // ---------- 2c. a feed on another host; conditional requests (ADR-0017, addendum 2026-12-02 (4)) ----------

    /** The shape of a Prom «Експорт товарів» link (the ID and hash_tag are made up). */
    private static String promExportUrl() {
        long id = 1_000_000 + Math.abs(UUID.randomUUID().getMostSignificantBits() % 9_000_000);
        return "https://my.prom.ua/cabinet/export_products/xml/" + id + "?hash_tag=0f1e2d3c4b5a69788796a5b4c3d2e1f0"
            + "&sales_notes=&product_ids=&label_ids=&exclude_fields=&html_description=0&yandex_cpa="
            + "&process_presence_sure=&languages=uk&group_ids=";
    }

    /** A Rozetka / Prom YML with one linen dress (S, M) whose pages are on the brand's Prom shop. */
    private static String promYml(String name) {
        return """
            <?xml version="1.0" encoding="UTF-8"?>
            <yml_catalog date="2026-12-02 10:00"><shop>
            <currencies><currency id="UAH" rate="1"/></currencies>
            <categories><category id="1">Сукні</category></categories>
            <offers>
            <offer id="p1-s" group_id="p1" available="true"><url>https://lileya.prom.ua/p1-dress.html</url>
            <price>2400</price><currencyId>UAH</currencyId><categoryId>1</categoryId>
            <picture>https://images.prom.ua/p1.jpg</picture><name_ua>%1$s</name_ua><param name="Розмір">S</param></offer>
            <offer id="p1-m" group_id="p1" available="true"><url>https://lileya.prom.ua/p1-dress.html</url>
            <price>2400</price><currencyId>UAH</currencyId><categoryId>1</categoryId>
            <picture>https://images.prom.ua/p1.jpg</picture><name_ua>%1$s</name_ua><param name="Розмір">M</param></offer>
            </offers></shop></yml_catalog>
            """.formatted(name);
    }

    @Test
    void aFeedOnAnotherHostIsAllowedOnlyAfterTheSiteIsVerified() throws Exception {
        String domain = newDomain();
        Brand brand = brand("info@" + domain, domain);
        String prom = promExportUrl();

        // Not verified: refused, on the feed field (the cabinet explains why).
        expectError(saveProfile(brand, "https://" + domain, prom, false), 400, "PROFILE_INVALID")
            .andExpect(jsonPath("$.error.fields.feedUrl").value("PROFILE_INVALID"));

        verify(brand).andExpect(status().isOk());
        saveProfile(brand, "https://" + domain, prom, false)
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.feedUrl").value(prom));
        // Still https only.
        expectError(saveProfile(brand, "https://" + domain, prom.replace("https://", "http://"), false), 400,
            "PROFILE_INVALID");
        // A website on another domain ends the verification: the foreign feed can't come along.
        expectError(saveProfile(brand, "https://" + newDomain(), prom, false), 400, "PROFILE_INVALID");
    }

    @Test
    void aPromExportIsReadWithoutItsRobotsTxt() throws Exception {
        Brand brand = verifiedBrand();
        String prom = promExportUrl();
        // my.prom.ua forbids every bot; the export link is the brand's own file, not a crawl.
        WEB.page("https://my.prom.ua/robots.txt", "text/plain", "User-agent: *\nDisallow: /\n");
        WEB.page(prom, "application/xml", promYml("Сукня лляна"));
        saveProfile(brand, "https://" + brand.domain(), prom, false).andExpect(status().isOk());

        postAs(brand, "/api/brand/import").andExpect(status().isAccepted());

        waitForImport(brand)
            .andExpect(jsonPath("$.status").value("DONE"))
            .andExpect(jsonPath("$.method").value("YML"))
            .andExpect(jsonPath("$.imported").value(1))
            .andExpect(jsonPath("$.feedNotModified").value(false))
            .andExpect(jsonPath("$.feedUnchangedSince").doesNotExist());
        assertThat(rows(brand)).singleElement()
            .satisfies(row -> assertThat(row.get("source_url")).isEqualTo(prom));
        assertThat(WEB.requestedUrls()).contains(prom).doesNotContain("https://my.prom.ua/robots.txt");
    }

    @Test
    void aFeedOnAnotherHostBehindAPrivateAddressIsNeverContacted() throws Exception {
        for (String ip : new String[] {"127.0.0.1", "10.0.0.7", "192.168.1.10", "169.254.169.254"}) {
            Brand brand = verifiedBrand();
            String host = "feeds-" + UUID.randomUUID().toString().substring(0, 8) + ".example.com";
            String feed = "https://" + host + "/export.xml";
            WEB.dns(host, ip);
            WEB.page(feed, "application/xml", promYml("Сукня"));
            saveProfile(brand, "https://" + brand.domain(), feed, false).andExpect(status().isOk());

            postAs(brand, "/api/brand/import").andExpect(status().isAccepted());

            waitForImport(brand)
                .andExpect(jsonPath("$.status").value("FAILED"))
                .andExpect(jsonPath("$.errorCode").value("SITE_UNREACHABLE"));
            assertThat(WEB.requestedUrls()).as(ip).noneMatch(url -> url.contains(host));
        }
    }

    @Test
    void aRedirectOfAForeignFeedIsCheckedAgain() throws Exception {
        Brand brand = verifiedBrand();
        String cdn = "cdn-" + UUID.randomUUID().toString().substring(0, 8) + ".example.net";
        String internal = "int-" + UUID.randomUUID().toString().substring(0, 8) + ".example.net";
        String feed = promExportUrl();
        WEB.dns(internal, "10.1.2.3");
        // A public CDN is followed …
        WEB.redirect(feed, "https://" + cdn + "/export.xml");
        WEB.page("https://" + cdn + "/export.xml", "application/xml", promYml("Сукня з CDN"));
        saveProfile(brand, "https://" + brand.domain(), feed, false).andExpect(status().isOk());
        postAs(brand, "/api/brand/import").andExpect(status().isAccepted());
        waitForImport(brand).andExpect(jsonPath("$.status").value("DONE"));
        assertThat(rows(brand)).singleElement().satisfies(row -> assertThat(row.get("name")).isEqualTo("Сукня з CDN"));

        // … an internal address is not.
        WEB.redirect(feed, "https://" + internal + "/export.xml");
        jdbc.sql("UPDATE brand_imports SET started_at = now() - interval '1 hour' WHERE brand_id = :b")
            .param("b", brand.id()).update();
        postAs(brand, "/api/brand/import").andExpect(status().isAccepted());
        waitForImport(brand).andExpect(jsonPath("$.errorCode").value("SITE_UNREACHABLE"));
        assertThat(WEB.requestedUrls()).noneMatch(url -> url.contains(internal));
    }

    @Test
    void anUnchangedFeedIsNotDownloadedOrImportedAgain() throws Exception {
        Brand brand = verifiedBrand();
        String feed = promExportUrl();
        String etag = "\"v1-" + brand.id() + "\"";
        String lastModified = "Tue, 01 Dec 2026 10:00:00 GMT";
        WEB.answer(feed, 200, Map.of("content-type", List.of("application/xml"), "etag", List.of(etag),
            "last-modified", List.of(lastModified)), promYml("Сукня лляна"));
        saveProfile(brand, "https://" + brand.domain(), feed, false).andExpect(status().isOk());
        postAs(brand, "/api/brand/import").andExpect(status().isAccepted());
        waitForImport(brand).andExpect(jsonPath("$.created").value(1));
        String firstSync = JsonPath.read(mvc.perform(get("/api/brand/import/status").session(brand.session()))
            .andReturn().getResponse().getContentAsString(), "$.lastSyncedAt");

        // The next sync asks with the validators; the server answers 304.
        WEB.answer(feed, 304, Map.of("etag", List.of(etag)), "");
        rerun(brand);

        waitForImport(brand)
            .andExpect(jsonPath("$.status").value("DONE"))
            .andExpect(jsonPath("$.feedNotModified").value(true))
            .andExpect(jsonPath("$.feedUnchangedSince").isString())
            // the report of the import that was not repeated stays
            .andExpect(jsonPath("$.method").value("YML"))
            .andExpect(jsonPath("$.total").value(1))
            .andExpect(jsonPath("$.imported").value(1))
            .andExpect(jsonPath("$.created").value(1))
            .andExpect(jsonPath("$.lastSyncedAt").value(org.hamcrest.Matchers.not(firstSync)));
        java.net.http.HttpRequest conditional = lastRequestTo(feed);
        assertThat(conditional.headers().firstValue("If-None-Match")).contains(etag);
        assertThat(conditional.headers().firstValue("If-Modified-Since")).contains(lastModified);
        assertThat(rows(brand)).singleElement().satisfies(row -> assertThat(row.get("name")).isEqualTo("Сукня лляна"));

        // Changed again: read and imported in full, new validators.
        WEB.answer(feed, 200, Map.of("content-type", List.of("application/xml"), "etag", List.of("\"v2\"")),
            promYml("Сукня лляна нова"));
        rerun(brand);
        waitForImport(brand)
            .andExpect(jsonPath("$.feedNotModified").value(false))
            .andExpect(jsonPath("$.feedUnchangedSince").doesNotExist())
            .andExpect(jsonPath("$.updated").value(1));
        assertThat(jdbc.sql("SELECT feed_etag FROM brand_imports WHERE brand_id = :b").param("b", brand.id())
            .query(String.class).single()).isEqualTo("\"v2\"");
        assertThat(jdbc.sql("SELECT feed_last_modified FROM brand_imports WHERE brand_id = :b")
            .param("b", brand.id()).query(String.class).optional()).isEmpty();
    }

    @Test
    void aServerWithoutValidatorsIsReadInFullEveryTime() throws Exception {
        Brand brand = verifiedBrand();
        String feed = "https://" + brand.domain() + "/rozetka.xml";
        WEB.page(feed, "application/xml", promYml("Сукня лляна"));
        saveProfile(brand, "https://" + brand.domain(), feed, false).andExpect(status().isOk());
        postAs(brand, "/api/brand/import").andExpect(status().isAccepted());
        waitForImport(brand).andExpect(jsonPath("$.status").value("DONE"));

        rerun(brand);
        waitForImport(brand)
            .andExpect(jsonPath("$.status").value("DONE"))
            .andExpect(jsonPath("$.feedNotModified").value(false))
            .andExpect(jsonPath("$.imported").value(1));
        java.net.http.HttpRequest second = lastRequestTo(feed);
        assertThat(second.headers().firstValue("If-None-Match")).isEmpty();
        assertThat(second.headers().firstValue("If-Modified-Since")).isEmpty();
    }

    @Test
    void validatorsOfAnotherFeedUrlAreNotSent() throws Exception {
        Brand brand = verifiedBrand();
        String first = "https://" + brand.domain() + "/feed-a.xml";
        String second = "https://" + brand.domain() + "/feed-b.xml";
        WEB.answer(first, 200, Map.of("content-type", List.of("application/xml"), "etag", List.of("\"a\"")),
            promYml("Сукня"));
        WEB.answer(second, 200, Map.of("content-type", List.of("application/xml"), "etag", List.of("\"b\"")),
            promYml("Сукня"));
        saveProfile(brand, "https://" + brand.domain(), first, false).andExpect(status().isOk());
        postAs(brand, "/api/brand/import").andExpect(status().isAccepted());
        waitForImport(brand).andExpect(jsonPath("$.status").value("DONE"));

        saveProfile(brand, "https://" + brand.domain(), second, false).andExpect(status().isOk());
        rerun(brand);
        waitForImport(brand).andExpect(jsonPath("$.status").value("DONE"));
        assertThat(lastRequestTo(second).headers().firstValue("If-None-Match")).isEmpty();
    }

    @Test
    void theFeedColumnsStartEmptyAndValidatorsNeedAUrl() throws Exception {
        Brand brand = verifiedBrand();
        BrandImportRepository repository = new BrandImportRepository(jdbc);
        assertThat(repository.claim(brand.id(), Duration.ofMinutes(10), Duration.ofHours(1))).isTrue();

        BrandImportState.Feed feed = repository.find(brand.id()).orElseThrow().feed();
        assertThat(feed).isEqualTo(BrandImportState.Feed.NONE);
        assertThat(feed.validatorsFor("https://x.ua/feed.xml")).isEqualTo(FeedValidators.NONE);
        assertThatThrownBy(() -> jdbc.sql("UPDATE brand_imports SET feed_etag = 'x' WHERE brand_id = :b")
                .param("b", brand.id()).update())
            .hasMessageContaining("brand_imports_feed_validators");
        assertThatThrownBy(() -> jdbc.sql("UPDATE brand_imports SET feed_validated_url = 'http://x.ua/f.xml' "
                + "WHERE brand_id = :b").param("b", brand.id()).update())
            .hasMessageContaining("brand_imports_feed_validated_url_https");
    }

    /** The next run of the same brand, past the 10-minute limit. */
    private void rerun(Brand brand) throws Exception {
        jdbc.sql("UPDATE brand_imports SET started_at = now() - interval '1 hour' WHERE brand_id = :b")
            .param("b", brand.id()).update();
        postAs(brand, "/api/brand/import").andExpect(status().isAccepted());
    }

    private static java.net.http.HttpRequest lastRequestTo(String url) {
        List<java.net.http.HttpRequest> to = WEB.requests().stream()
            .filter(request -> request.uri().toString().equals(url)).toList();
        assertThat(to).isNotEmpty();
        return to.get(to.size() - 1);
    }

    // ---------- helpers ----------

    private ImportedItem item(String path, String name, int price, boolean available) {
        return new ImportedItem(path, "x", name, price, "https://cdn.example.com" + path + ".jpg",
            "https://" + currentDomain + path, available, List.of(new ProductSize("M", available)), List.of(), null, null);
    }

    private String currentDomain;

    private static ImportBatch complete(ImportedItem... items) {
        Set<String> listed = new java.util.LinkedHashSet<>();
        for (ImportedItem item : items) {
            listed.add(item.externalId());
        }
        return new ImportBatch(List.of(items), true, listed, "sitemap", null, 0);
    }

    private Brand verifiedBrand() throws Exception {
        String domain = newDomain();
        Brand brand = brand("info@" + domain, domain);
        verify(brand).andExpect(status().isOk());
        return brand;
    }

    private Brand brand(String email) throws Exception {
        return brand(email.replace("@", "-" + UUID.randomUUID().toString().substring(0, 8) + "@"), newDomain());
    }

    private Brand brand(String email, String domain) throws Exception {
        currentDomain = domain;
        var result = mvc.perform(post("/api/brand/register").with(csrf())
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"email\":\"" + email + "\",\"password\":\"secret-123\",\"contactName\":\"Olena\",\"name\":\"Lileya\","
                    + "\"websiteUrl\":\"https://" + domain + "\"}"))
            .andExpect(status().isCreated())
            .andReturn();
        String brandId = JsonPath.read(result.getResponse().getContentAsString(), "$.brandId");
        return new Brand((MockHttpSession) result.getRequest().getSession(false), UUID.fromString(brandId), domain);
    }

    private static String newDomain() {
        return "b" + UUID.randomUUID().toString().substring(0, 12) + ".ua";
    }

    private String token(Brand brand) throws Exception {
        String json = mvc.perform(get("/api/brand/profile").session(brand.session()))
            .andExpect(status().isOk()).andReturn().getResponse().getContentAsString();
        String token = JsonPath.read(json, "$.verificationToken");
        assertThat(token).matches("[a-z0-9]{32}");
        return token;
    }

    private boolean isVerified(Brand brand) throws Exception {
        String json = mvc.perform(get("/api/brand/profile").session(brand.session()))
            .andReturn().getResponse().getContentAsString();
        return JsonPath.read(json, "$.siteDomain") != null;
    }

    private ResultActions verify(Brand brand) throws Exception {
        return postAs(brand, "/api/brand/site/verify");
    }

    private ResultActions postAs(Brand brand, String path) throws Exception {
        return mvc.perform(post(path).with(csrf()).session(brand.session()));
    }

    private ResultActions saveProfile(Brand brand, String websiteUrl, String feedUrl, boolean consent) throws Exception {
        return mvc.perform(put("/api/brand/profile").with(csrf()).session(brand.session())
            .contentType(MediaType.APPLICATION_JSON)
            .content("{\"name\":\"Lileya\",\"websiteUrl\":" + quoted(websiteUrl) + ",\"feedUrl\":" + quoted(feedUrl)
                + ",\"logoImageId\":null,\"logoUrl\":null,\"consentGiven\":" + consent + "}"));
    }

    private static String quoted(String value) {
        return value == null ? "null" : "\"" + value + "\"";
    }

    private ResultActions publishAll(Brand brand) throws Exception {
        StringBuilder ids = new StringBuilder();
        for (Map<String, Object> row : rows(brand)) {
            ids.append(ids.isEmpty() ? "" : ",").append('"').append(row.get("id")).append('"');
        }
        return mvc.perform(post("/api/brand/products/publish").with(csrf()).session(brand.session())
            .contentType(MediaType.APPLICATION_JSON).content("{\"ids\":[" + ids + "]}"));
    }

    private String createCard(Brand brand) throws Exception {
        String body = mvc.perform(post("/api/brand/products").with(csrf()).session(brand.session())
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"name\":\"Ручна сукня\",\"priceUah\":2400,\"photoImageId\":null,"
                    + "\"photoUrl\":\"https://cdn.example.com/x.jpg\",\"productUrl\":\"https://brand.example.com/x\"}"))
            .andExpect(status().isCreated())
            .andReturn().getResponse().getContentAsString();
        return JsonPath.read(body, "$.id");
    }

    private ResultActions waitForImport(Brand brand) throws Exception {
        for (int i = 0; i < 100; i++) {
            String json = mvc.perform(get("/api/brand/import/status").session(brand.session()))
                .andReturn().getResponse().getContentAsString();
            if (!"RUNNING".equals(JsonPath.read(json, "$.status"))) {
                break;
            }
            Thread.sleep(100);
        }
        return mvc.perform(get("/api/brand/import/status").session(brand.session())).andExpect(status().isOk());
    }

    private List<Map<String, Object>> rows(Brand brand) {
        return jdbc.sql("""
                SELECT id, name, price_uah, photo_url, status, source_url, material, sizes::text AS sizes,
                       array_to_string(edited_fields, ',') AS edited_fields, external_id
                FROM products WHERE brand_id = :id AND external_id IS NOT NULL ORDER BY external_id
                """)
            .param("id", brand.id()).query().listOfRows();
    }

    private String idOf(Brand brand, String externalId) {
        return rows(brand).stream().filter(row -> externalId.equals(row.get("external_id")))
            .findFirst().orElseThrow().get("id").toString();
    }

    private java.time.OffsetDateTime missingSince(String id) {
        return jdbc.sql("SELECT missing_since FROM products WHERE id = :id").param("id", UUID.fromString(id))
            .query(java.time.OffsetDateTime.class).list().get(0);
    }

    private Map<String, String> statuses(Brand brand) {
        Map<String, String> result = new java.util.LinkedHashMap<>();
        rows(brand).forEach(row -> result.put((String) row.get("external_id"), (String) row.get("status")));
        return result;
    }

    private static ResultActions expectError(ResultActions actions, int status, String code) throws Exception {
        return actions
            .andExpect(status().is(status))
            .andExpect(jsonPath("$.error.code").value(code))
            .andExpect(jsonPath("$.error.message").isString());
    }
}
