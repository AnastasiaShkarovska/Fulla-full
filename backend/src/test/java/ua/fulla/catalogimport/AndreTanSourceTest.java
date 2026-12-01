package ua.fulla.catalogimport;

import static org.assertj.core.api.Assertions.assertThat;

import java.io.IOException;
import java.net.URI;
import org.junit.jupiter.api.Test;
import ua.fulla.catalogimport.JsonLdSitemapImporter.Site;
import ua.fulla.products.ProductColor;
import ua.fulla.products.ProductSize;

/**
 * Andre Tan, a single-brand source of the demo import (ADR-0014) with its own page rules: the
 * JSON-LD of a product page lists only the «similar products» carousel (no {@code url}), so the
 * product is read from the page's main block. The fixtures are trimmed copies of andretan.ua pages
 * from 30.11.2026; nothing here touches the network.
 */
class AndreTanSourceTest {

    static final URI HOME = URI.create("https://andretan.ua");
    static final String COAT = "https://andretan.ua/products/palto-43058_3";
    static final String COAT_DARK = "https://andretan.ua/products/palto-43058_2";
    static final String SKIRT_NO_PHOTO = "https://andretan.ua/products/yubka-28049o";

    static final JsonLdSitemapImporter ANDRE_TAN =
        new JsonLdSitemapImporter("andretan", HOME, "Andre Tan", Site.ANDRE_TAN);

    final FakeWeb web = new FakeWeb();

    @Test
    void theProductOfThePageComesFromTheMainBlockNotFromTheSimilarProducts() {
        ImportedItem coat = ANDRE_TAN.parseProduct(Fixtures.text("andretan-product.html"), COAT).orElseThrow();

        assertThat(coat.externalId()).isEqualTo("/products/palto-43058_3");
        assertThat(coat.brandName()).isEqualTo("Andre Tan");
        // Not «Бежевий жакет … — 43030», the first Product of the page's JSON-LD.
        assertThat(coat.name()).isEqualTo("Пальто довге на запах з поясом та високим коміром бежеве");
        assertThat(coat.priceUah()).isEqualTo(12999);
        assertThat(coat.photoUrl()).isEqualTo("https://andretan.ua/files/products/43058_beige_1.1024x1150.jpg");
        assertThat(coat.productUrl()).isEqualTo(COAT);
        assertThat(coat.available()).isTrue();
        assertThat(coat.sizes()).containsExactly(new ProductSize("XS", true), new ProductSize("S", true),
            new ProductSize("M", true), new ProductSize("L", true), new ProductSize("XL", true));
        assertThat(coat.colors()).extracting(ProductColor::name).containsExactly("бежевий");
        assertThat(coat.material()).isEqualTo("50%віскоза,45%поліестер,5%вовнаПідкладка:50%віскоза,50%поліестер");
        assertThat(coat.sourceCategories()).containsExactly("Верхній одяг");
    }

    @Test
    void aJsonLdProductIsUsedOnlyWhenItsUrlIsThisPage() {
        String html = """
            <html><head><link rel="canonical" href="https://andretan.ua/products/sukniya-1">
            <script type="application/ld+json">[
              {"@type": "Product", "name": "Жакет — 43030", "image": "https://andretan.ua/files/a.jpg",
               "offers": {"@type": "Offer", "price": "7599", "priceCurrency": "UAH"}},
              {"@type": "Product", "name": "Сукня міді", "url": "https://andretan.ua/products/sukniya-1/",
               "sku": "50001", "image": "https://andretan.ua/files/b.jpg",
               "offers": {"@type": "Offer", "price": "4599", "priceCurrency": "UAH",
                          "availability": "https://schema.org/InStock"}}
            ]</script></head><body></body></html>""";

        ImportedItem dress = ANDRE_TAN.parseProduct(html, "https://andretan.ua/products/sukniya-1").orElseThrow();

        assertThat(dress.name()).isEqualTo("Сукня міді");
        assertThat(dress.priceUah()).isEqualTo(4599);
        assertThat(dress.photoUrl()).isEqualTo("https://andretan.ua/files/b.jpg");
    }

    @Test
    void aPageWithoutGalleryPhotosGivesNothing() {
        // Only the shop's «no image» picture; the similar products of the JSON-LD do have photos.
        assertThat(ANDRE_TAN.parseProduct(Fixtures.text("andretan-product-no-photo.html"), SKIRT_NO_PHOTO)).isEmpty();
    }

    @Test
    void sitemapGivesOnlyProductPagesNewestFirst() throws IOException {
        assertThat(ANDRE_TAN.productUrls(Fixtures.text("andretan-sitemap.xml")))
            .containsExactly(COAT, COAT_DARK, SKIRT_NO_PHOTO);
    }

    @Test
    void twoPagesOfOneModelGiveOneCard() throws IOException {
        // palto-43058_2 (another colour) has the same data-sku 43058 as palto-43058_3.
        web.page("https://andretan.ua/sitemap.xml", "text/xml", Fixtures.text("andretan-sitemap.xml"))
            .page(COAT, "text/html; charset=utf-8", Fixtures.text("andretan-product.html"))
            .page(COAT_DARK, "text/html; charset=utf-8", Fixtures.text("andretan-product-same-sku.html"))
            .page(SKIRT_NO_PHOTO, "text/html; charset=utf-8", Fixtures.text("andretan-product-no-photo.html"));
        PoliteFetcher fetcher = web.fetcher("andretan.ua", 100);
        fetcher.loadRobots();

        Crawl crawl = Crawl.fresh();
        ANDRE_TAN.crawl(fetcher, crawl);

        // The walk goes in URL order, so the first page of the model (_2) is the one kept.
        assertThat(crawl.read()).extracting(read -> read.item().externalId()).containsExactly("/products/palto-43058_2");
        assertThat(crawl.passComplete()).isTrue();
        assertThat(crawl.clean()).isTrue();
    }

    @Test
    void trailingModelCodeIsRemovedFromTheName() {
        assertThat(JsonLdSitemapImporter.withoutTrailingCode("Пальто бежеве — 43058", "43058")).isEqualTo("Пальто бежеве");
        assertThat(JsonLdSitemapImporter.withoutTrailingCode("Спідниця-28049O", "28049O")).isEqualTo("Спідниця-28049O");
        assertThat(JsonLdSitemapImporter.withoutTrailingCode("Сукня — 1", null)).isEqualTo("Сукня — 1");
    }
}
