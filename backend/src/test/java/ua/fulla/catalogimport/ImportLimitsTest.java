package ua.fulla.catalogimport;

import static org.assertj.core.api.Assertions.assertThat;

import java.io.ByteArrayInputStream;
import java.io.IOException;
import java.net.URI;
import java.nio.charset.StandardCharsets;
import java.util.List;
import java.util.Map;
import java.util.stream.Collectors;
import java.util.stream.IntStream;
import org.junit.jupiter.api.Test;
import ua.fulla.catalogimport.JsonLdSitemapImporter.Site;

/**
 * The product caps of the demo import (ADR-0014, addendum 2026-12-01): a single-brand source may
 * give more than 5 products, up to the 50 of the source; a Всі. Свої collection gives at most
 * {@code max-products-per-collection}; the hard caps of 50 products and 100 requests still hold.
 * Generated pages, no network.
 */
class ImportLimitsTest {

    static final URI HOME = URI.create("https://andretan.ua");
    static final JsonLdSitemapImporter ANDRE_TAN =
        new JsonLdSitemapImporter("andretan", HOME, "Andre Tan", Site.ANDRE_TAN);

    final FakeWeb web = new FakeWeb();

    /** A sitemap of {@code count} product pages, each with one dress in stock. */
    private void site(int count) {
        String urls = IntStream.rangeClosed(1, count)
            .mapToObj(i -> "<url><loc>" + page(i) + "</loc></url>")
            .collect(Collectors.joining());
        web.page("https://andretan.ua/sitemap.xml", "text/xml",
            "<urlset xmlns=\"http://www.sitemaps.org/schemas/sitemap/0.9\">" + urls + "</urlset>");
        for (int i = 1; i <= count; i++) {
            web.page(page(i), "text/html; charset=utf-8", """
                <html><head><link rel="canonical" href="%1$s">
                <script type="application/ld+json">
                  {"@type": "Product", "name": "Сукня міді %2$d", "url": "%1$s", "sku": "S-%2$d",
                   "image": "https://andretan.ua/files/dress-%2$d.jpg",
                   "offers": {"@type": "Offer", "price": "4599", "priceCurrency": "UAH",
                              "availability": "https://schema.org/InStock"}}
                </script></head><body></body></html>""".formatted(page(i), i));
        }
    }

    private static String page(int i) {
        return "https://andretan.ua/products/suknia-" + i;
    }

    private ImportBatch fetch(int maxRequests, int maxProducts) throws IOException {
        PoliteFetcher fetcher = web.fetcher("andretan.ua", maxRequests);
        fetcher.loadRobots();
        ImportBatch batch = ANDRE_TAN.fetch(fetcher, maxProducts);
        assertThat(fetcher.requestsMade()).as("never more than the request cap").isLessThanOrEqualTo(maxRequests);
        return batch;
    }

    @Test
    void singleBrandSourceGivesMoreThanFiveProducts() throws IOException {
        site(12);

        assertThat(fetch(100, 50).items()).hasSize(12);
    }

    @Test
    void singleBrandSourceStopsAtFiftyProducts() throws IOException {
        site(70);

        assertThat(fetch(100, 50).items()).hasSize(50);
    }

    @Test
    void requestCapStopsTheRunWithWhatItHasRead() throws IOException {
        // One request per product page: with 20 requests (robots.txt and the sitemap included)
        // the run ends with fewer than 50 products, and no error.
        site(70);

        ImportBatch batch = fetch(20, 50);

        assertThat(batch.items()).hasSizeBetween(1, 18);
    }

    @Test
    void configuredLimitsAreClampedToTheAdr() {
        var properties = new ImportProperties(true, null, 500, 1000, 999, null, List.of());

        assertThat(properties.maxProducts()).isEqualTo(50);
        assertThat(properties.maxRequests()).isEqualTo(100);
        assertThat(properties.maxPerCollection()).as("never above the source's cap").isEqualTo(50);
    }

    @Test
    void collectionCapIsFifteenByDefaultAndAtLeastOne() {
        assertThat(new ImportProperties(true, null, null, null, null, null, null).maxPerCollection()).isEqualTo(15);
        assertThat(new ImportProperties(true, null, null, null, 0, null, null).maxPerCollection()).isEqualTo(1);
        assertThat(new ImportProperties(true, null, null, null, 20, null, null).maxPerCollection()).isEqualTo(20);
    }

    // ---------- Всі. Свої: collections ----------

    /** A feed of {@code perCollection} dresses in each of the collections A, B, C and D, in that order. */
    private static ByteArrayInputStream feed(int perCollection) {
        StringBuilder items = new StringBuilder();
        for (String collection : List.of("A", "B", "C", "D")) {
            for (int i = 1; i <= perCollection; i++) {
                String id = "P-" + collection + "-" + i;
                items.append("""
                    <item><g:id>%1$s-M</g:id><g:item_group_id>%1$s</g:item_group_id>
                    <g:title>Сукня %1$s</g:title><g:product_type>Жіночі сукні</g:product_type>
                    <g:link>https://vsisvoi.ua/store/%1$s</g:link>
                    <g:image_link>https://media2.vsisvoi.ua/%1$s.jpg</g:image_link>
                    <g:availability>in_stock</g:availability><g:price>1000 UAH</g:price>
                    <g:brand>Колекція %2$s</g:brand><g:size>M</g:size></item>
                    """.formatted(id, collection));
            }
        }
        String xml = "<rss xmlns:g=\"http://base.google.com/ns/1.0\" version=\"2.0\"><channel>" + items
            + "</channel></rss>";
        return new ByteArrayInputStream(xml.getBytes(StandardCharsets.UTF_8));
    }

    private static Map<String, Long> perCollection(List<ImportedItem> items) {
        return items.stream().collect(Collectors.groupingBy(ImportedItem::brandName, Collectors.counting()));
    }

    @Test
    void oneCollectionGivesAtMostItsCapAndTheOthersFillTheSource() throws IOException {
        List<ImportedItem> items = VsiSvoiFeedImporter.parse(feed(20), 50, 15);

        assertThat(perCollection(items)).containsExactlyInAnyOrderEntriesOf(Map.of(
            "Колекція A", 15L, "Колекція B", 15L, "Колекція C", 15L, "Колекція D", 5L));
        assertThat(items).as("never more than the source's 50").hasSize(50);
    }

    @Test
    void collectionCapDefaultsToFifteen() throws IOException {
        List<ImportedItem> items = VsiSvoiFeedImporter.parse(feed(20), 50);

        assertThat(perCollection(items).get("Колекція A")).isEqualTo(15L);
    }

    @Test
    void smallCollectionsGiveAllTheirProducts() throws IOException {
        // More than the old cap of 5 per brand: all 8 of each collection come in.
        List<ImportedItem> items = VsiSvoiFeedImporter.parse(feed(8), 50, 15);

        assertThat(perCollection(items).values()).containsOnly(8L);
        assertThat(items).hasSize(32);
    }
}
