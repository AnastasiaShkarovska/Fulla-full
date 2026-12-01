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

    @Test
    void demoSourceTakesMoreThanFiveProductsUpToTheSourceCap() throws IOException {
        String products = IntStream.rangeClosed(1, 60).mapToObj(i -> """
            {"id": %d, "title": "Сорочка %d", "handle": "shirt-%d", "product_type": "Сорочки",
             "variants": [{"id": %d, "price": "4900.00", "available": true}],
             "images": [{"src": "https://cdn.shopify.com/s/files/shirt-%d.jpg"}]}""".formatted(i, i, i, i, i))
            .collect(Collectors.joining(",", "{\"products\": [", "]}"));
        web.page(SHOPIFY, "application/json", products);

        ImportBatch batch = fetch(50); // what the job asks for

        assertThat(batch.items()).as("the source's cap of 50, not the old 5 per brand")
            .hasSize(ImportProperties.MAX_PRODUCTS);
        assertThat(batch.listedIds()).as("all products are still listed").hasSize(60);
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
