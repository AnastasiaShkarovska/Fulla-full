package ua.fulla.catalogimport;

import static org.assertj.core.api.Assertions.assertThat;

import java.io.IOException;
import java.net.URI;
import java.util.Map;
import java.util.function.Function;
import java.util.stream.Collectors;
import java.util.stream.IntStream;
import org.junit.jupiter.api.Test;

/**
 * Gunia Project, a single-brand source of the demo import (ADR-0014) configured only in
 * application-dev.yml and read by {@link GenericSiteImporter}. The fixture is a trimmed copy of
 * {@code https://guniaproject.com.ua/products.json} (the UAH store) from 30.11.2026; nothing here
 * touches the network.
 */
class GuniaSourceTest {

    static final URI HOME = URI.create("https://guniaproject.com.ua");
    static final String SHOPIFY = "https://guniaproject.com.ua/products.json?limit=250";

    final FakeWeb web = new FakeWeb();

    @Test
    void shopifyListingGivesTheClothingInHryvnias() throws IOException {
        web.page(SHOPIFY, "application/json; charset=utf-8", Fixtures.text("gunia-products.json"));

        ImportBatch batch = fetch(50);

        assertThat(batch.method()).isEqualTo("shopify");
        assertThat(batch.complete()).isTrue();
        Map<String, ImportedItem> items = batch.items().stream()
            .collect(Collectors.toMap(ImportedItem::externalId, Function.identity()));
        assertThat(items).containsOnlyKeys("/products/kardigan-gunia-siriy", "/products/spidnicya-plahta-klasichna-chorna");

        ImportedItem skirt = items.get("/products/spidnicya-plahta-klasichna-chorna");
        assertThat(skirt.brandName()).isEqualTo("Gunia Project");
        assertThat(skirt.name()).isEqualTo("Спідниця-плахта класична чорна");
        assertThat(skirt.priceUah()).isEqualTo(11200);
        assertThat(skirt.productUrl()).isEqualTo("https://guniaproject.com.ua/products/spidnicya-plahta-klasichna-chorna");
        assertThat(skirt.photoUrl()).startsWith("https://cdn.shopify.com/");
        assertThat(skirt.available()).isTrue();

        ImportedItem cardigan = items.get("/products/kardigan-gunia-siriy");
        assertThat(cardigan.priceUah()).isEqualTo(10500);
        assertThat(cardigan.available()).as("every size sold out").isFalse();

        assertThat(batch.skipped()).as("the ceramic plate is not clothing").isEqualTo(1);
        assertThat(web.requestedUrls()).containsExactly("https://guniaproject.com.ua/robots.txt", SHOPIFY);
    }

    @Test
    void codeAndOriginComeFromTheConfig() {
        CatalogImporter importer = GenericSiteImporter.demoSource("gunia", HOME, "Gunia Project");

        assertThat(importer.code()).isEqualTo("gunia");
        assertThat(importer.baseUrl()).isEqualTo(HOME);
        assertThat(importer.marketplaceName()).as("a single brand").isNull();
    }

    /** {@code count} shirts, numbered from {@code from}, as one page of products.json. */
    private static String shirts(int from, int count) {
        return IntStream.range(from, from + count).mapToObj(i -> """
            {"id": %d, "title": "Сорочка %d", "handle": "shirt-%d", "product_type": "Сорочки",
             "variants": [{"id": %d, "price": "4900.00", "available": true}],
             "images": [{"src": "https://cdn.shopify.com/s/files/shirt-%d.jpg"}]}""".formatted(i, i, i, i, i))
            .collect(Collectors.joining(",", "{\"products\": [", "]}"));
    }

    static final String PAGE = "https://guniaproject.com.ua/products.json?limit=250&page=";

    @Test
    void wholeShopifyCatalogueIsReadPageByPageWithoutACap() throws IOException {
        web.page(SHOPIFY, "application/json", shirts(1, 250)).page(PAGE + 2, "application/json", shirts(251, 10));
        PoliteFetcher fetcher = web.fetcher("guniaproject.com.ua", 100);
        fetcher.loadRobots();
        Crawl crawl = Crawl.fresh();

        GenericSiteImporter.demoSource("gunia", HOME, "Gunia Project").crawl(fetcher, crawl);

        assertThat(crawl.read()).as("all 260, not 50").hasSize(260);
        assertThat(crawl.passComplete()).as("page 2 is not full: the end").isTrue();
        assertThat(web.requestedUrls()).contains(SHOPIFY, PAGE + 2).doesNotContain(PAGE + 1, PAGE + 3);
    }

    @Test
    void firstShopifyPageHasNoPageParameterSoRobotsTxtAllowsIt() throws IOException {
        // Gunia's robots.txt: «Disallow: /*&page=». Page 1 without the parameter is allowed and
        // gives the whole small catalogue; the sitemap's product pages (429) are never asked.
        web.page("https://guniaproject.com.ua/robots.txt", "text/plain", """
                User-agent: *
                Disallow: /*?page=
                Disallow: /*&page=
                """)
            .page(SHOPIFY, "application/json", shirts(1, 70));
        PoliteFetcher fetcher = web.fetcher("guniaproject.com.ua", 100);
        fetcher.loadRobots();
        Crawl crawl = Crawl.fresh();

        GenericSiteImporter.demoSource("gunia", HOME, "Gunia Project").crawl(fetcher, crawl);

        assertThat(crawl.read()).hasSize(70);
        assertThat(crawl.passComplete()).isTrue();
        assertThat(web.requestedUrls()).containsExactly("https://guniaproject.com.ua/robots.txt", SHOPIFY);
        assertThat(GenericSiteImporter.shopifyPage(1)).isEqualTo("/products.json?limit=250");
        assertThat(GenericSiteImporter.shopifyPage(2)).isEqualTo("/products.json?limit=250&page=2");
    }

    @Test
    void laterShopifyPagesForbiddenByRobotsTxtEndThePassWithoutHiding() throws IOException {
        web.page("https://guniaproject.com.ua/robots.txt", "text/plain", "User-agent: *\nDisallow: /*&page=\n")
            .page(SHOPIFY, "application/json", shirts(1, 250))
            .page(PAGE + 2, "application/json", shirts(251, 10));
        PoliteFetcher fetcher = web.fetcher("guniaproject.com.ua", 100);
        fetcher.loadRobots();
        Crawl crawl = Crawl.fresh();

        GenericSiteImporter.demoSource("gunia", HOME, "Gunia Project").crawl(fetcher, crawl);

        assertThat(crawl.read()).hasSize(250);
        assertThat(web.requestedUrls()).doesNotContain(PAGE + 2);
        assertThat(crawl.passComplete()).as("the pass ends").isTrue();
    }

    @Test
    void shopifyPassGoesOnAtTheNextPageAfterTheBudget() throws IOException {
        web.page(SHOPIFY, "application/json", shirts(1, 250)).page(PAGE + 2, "application/json", shirts(251, 10));
        // robots.txt + page 1: the budget is used up before page 2.
        PoliteFetcher first = web.fetcher("guniaproject.com.ua", 2);
        first.loadRobots();
        Crawl run1 = Crawl.fresh();
        GenericSiteImporter.demoSource("gunia", HOME, "Gunia Project").crawl(first, run1);

        assertThat(run1.read()).hasSize(250);
        assertThat(run1.passComplete()).isFalse();
        assertThat(run1.nextCursor()).isEqualTo("shopify|2");

        PoliteFetcher second = web.fetcher("guniaproject.com.ua", 100);
        second.loadRobots();
        Crawl run2 = new Crawl(run1.nextCursor(), null, Map.of(), null, null);
        GenericSiteImporter.demoSource("gunia", HOME, "Gunia Project").crawl(second, run2);

        assertThat(run2.read()).extracting(read -> read.item().externalId()).hasSize(10).first()
            .isEqualTo("/products/shirt-251");
        assertThat(run2.passComplete()).isTrue();
    }

    @Test
    void productListedTwiceWithTheSameSkuIsImportedOnce() throws IOException {
        web.page(SHOPIFY, "application/json", """
            {"products": [
              {"id": 1, "title": "Сорочка лляна", "handle": "shirt-linen", "product_type": "Сорочки",
               "variants": [{"id": 11, "sku": "RD-SH01 S", "price": "4900.00", "available": true}],
               "images": [{"src": "https://cdn.shopify.com/s/files/shirt.jpg"}]},
              {"id": 2, "title": "Сорочка лляна (копія)", "handle": "shirt-linen-copy", "product_type": "Сорочки",
               "variants": [{"id": 21, "sku": "rd-sh01 s", "price": "4900.00", "available": true}],
               "images": [{"src": "https://cdn.shopify.com/s/files/shirt.jpg"}]},
              {"id": 3, "title": "Сорочка біла", "handle": "shirt-white", "product_type": "Сорочки",
               "variants": [{"id": 31, "sku": "RD-SH02 S", "price": "4500.00", "available": true}],
               "images": [{"src": "https://cdn.shopify.com/s/files/white.jpg"}]}
            ]}""");

        ImportBatch batch = fetch(50);

        assertThat(batch.items()).extracting(ImportedItem::externalId)
            .containsExactly("/products/shirt-linen", "/products/shirt-white");
    }

    private ImportBatch fetch(int max) throws IOException {
        PoliteFetcher fetcher = web.fetcher("guniaproject.com.ua", 100);
        fetcher.loadRobots();
        return GenericSiteImporter.demoSource("gunia", HOME, "Gunia Project").fetch(fetcher, max);
    }
}
