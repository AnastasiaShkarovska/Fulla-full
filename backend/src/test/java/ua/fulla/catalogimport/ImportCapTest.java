package ua.fulla.catalogimport;

import static org.assertj.core.api.Assertions.assertThat;

import java.io.IOException;
import java.net.URI;
import java.time.Instant;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.stream.Collectors;
import java.util.stream.IntStream;
import org.junit.jupiter.api.Test;
import ua.fulla.catalogimport.JsonLdSitemapImporter.Site;
import ua.fulla.products.ImportedPage;
import ua.fulla.products.ProductColor;
import ua.fulla.products.ProductSize;
import ua.fulla.products.PublishedImport;

/**
 * The cap per source of the demo import (ADR-0014, addendum 2026-12-02) without a database: the
 * pass ends at the cap with no more requests, 0 means no cap, and an update run of a full source
 * only refreshes its cards. One place for every importer type: {@link Crawl} and the fetcher's
 * stop condition. Generated pages, no network.
 */
class ImportCapTest {

    static final URI HOME = URI.create("https://andretan.ua");
    static final JsonLdSitemapImporter SITEMAP_SOURCE =
        new JsonLdSitemapImporter("andretan", HOME, "Andre Tan", Site.ANDRE_TAN);
    static final String SITEMAP = "https://andretan.ua/sitemap.xml";
    static final Instant LAST_PASS = Instant.parse("2026-11-30T00:00:00Z");
    static final Instant PASS_START = Instant.parse("2026-12-02T10:00:00Z");

    final FakeWeb web = new FakeWeb();

    static String page(int i) {
        return "https://andretan.ua/products/suknia-%03d".formatted(i);
    }

    /** Product pages 001…count (URL order = number order), each with this lastmod. */
    private void sitemapSite(int count, String lastmod) {
        String urls = IntStream.rangeClosed(1, count)
            .mapToObj(i -> "<url><loc>" + page(i) + "</loc><lastmod>" + lastmod + "</lastmod></url>")
            .collect(Collectors.joining());
        web.page(SITEMAP, "text/xml", "<urlset xmlns=\"http://www.sitemaps.org/schemas/sitemap/0.9\">" + urls + "</urlset>");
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

    private PoliteFetcher fetcher(String host, int maxRequests, Crawl crawl) {
        PoliteFetcher fetcher = web.fetcher(host, maxRequests);
        fetcher.loadRobots();
        return fetcher.stopWhen(crawl::capReached);
    }

    /** A first pass with this cap (nothing Published yet). */
    private static Crawl firstPass(int cap) {
        return Crawl.fresh().startedAt(PASS_START, true).withCap(cap, List.of());
    }

    // ---------- the first pass ----------

    @Test
    void theCapStopsThePassAt300WithNoMoreRequests() throws IOException {
        sitemapSite(320, "2026-11-01");
        Crawl crawl = firstPass(300);
        PoliteFetcher fetcher = fetcher("andretan.ua", 1000, crawl);

        SITEMAP_SOURCE.crawl(fetcher, crawl);

        assertThat(crawl.read()).hasSize(300);
        assertThat(crawl.read().getLast().pageUrl()).isEqualTo(page(300));
        assertThat(crawl.capReached()).isTrue();
        assertThat(crawl.passComplete()).as("the pass is done: the update runs only refresh").isTrue();
        assertThat(crawl.capped()).isTrue();
        assertThat(crawl.nextCursor()).isNull();
        assertThat(web.requestedUrls()).as("no request after the 300th card").doesNotContain(page(301), page(320));
        assertThat(fetcher.requestsMade()).as("robots.txt + sitemap + 300 pages").isEqualTo(302);
    }

    @Test
    void zeroMeansNoCapAndTheWholeCatalogueIsRead() throws IOException {
        sitemapSite(320, "2026-11-01");
        Crawl crawl = firstPass(0);

        SITEMAP_SOURCE.crawl(fetcher("andretan.ua", 1000, crawl), crawl);

        assertThat(crawl.read()).hasSize(320);
        assertThat(crawl.passComplete()).isTrue();
        assertThat(crawl.capped()).isFalse();
        assertThat(crawl.capReached()).as("never without a cap").isFalse();
    }

    @Test
    void aPassThatStopsAtTheRequestBudgetBeforeTheCapKeepsItsCursor() throws IOException {
        sitemapSite(30, "2026-11-01");
        Crawl crawl = firstPass(300);

        // robots.txt + sitemap + 10 pages.
        SITEMAP_SOURCE.crawl(fetcher("andretan.ua", 12, crawl), crawl);

        assertThat(crawl.read()).hasSize(10);
        assertThat(crawl.passComplete()).isFalse();
        assertThat(crawl.nextCursor()).isEqualTo("sitemap|" + page(10));
    }

    @Test
    void theNextRunOfAPassTakesOnlyTheRoomLeft() throws IOException {
        sitemapSite(30, "2026-11-01");
        // Run 2 of the pass: pages 1…8 were stored by run 1 (synced after the pass began).
        List<PublishedImport> published = IntStream.rangeClosed(1, 8)
            .mapToObj(i -> new PublishedImport("id-" + i, page(i), PASS_START.plusSeconds(i))).toList();
        Crawl crawl = new Crawl("sitemap|" + page(8), null, Map.of(), null, null).startedAt(PASS_START, true)
            .withCap(10, published);

        SITEMAP_SOURCE.crawl(fetcher("andretan.ua", 1000, crawl), crawl);

        assertThat(crawl.read()).extracting(Crawl.Read::pageUrl).containsExactly(page(9), page(10));
        assertThat(crawl.passComplete()).isTrue();
        assertThat(web.requestedUrls()).doesNotContain(page(11));
    }

    // ---------- the update runs of a full source ----------

    @Test
    void anUpdateRunOfAFullSourceOnlyRefreshesItsCardsAndReadsNoNewPage() throws IOException {
        // The source has its 5 cards (pages 1…5); the site now also has pages 6…9. Page 3 changed.
        sitemapSite(9, "2026-11-01");
        web.page(SITEMAP, "text/xml", "<urlset xmlns=\"http://www.sitemaps.org/schemas/sitemap/0.9\">"
            + IntStream.rangeClosed(1, 9).mapToObj(i -> "<url><loc>" + page(i) + "</loc><lastmod>"
                + (i == 3 ? "2026-12-01" : "2026-11-01") + "</lastmod></url>").collect(Collectors.joining())
            + "</urlset>");
        Map<String, ImportedPage> known = new HashMap<>();
        List<PublishedImport> published = IntStream.rangeClosed(1, 5).mapToObj(i -> {
            known.put(page(i), new ImportedPage(page(i), "2026-11-01", LAST_PASS));
            return new PublishedImport("id-" + i, page(i), LAST_PASS);
        }).toList();
        Crawl crawl = new Crawl(null, LAST_PASS, known, null, null).startedAt(PASS_START, true).withCap(5, published);
        PoliteFetcher fetcher = fetcher("andretan.ua", 1000, crawl);

        SITEMAP_SOURCE.crawl(fetcher, crawl);

        assertThat(crawl.read()).extracting(Crawl.Read::pageUrl).as("only the changed card").containsExactly(page(3));
        assertThat(crawl.unchangedPages()).containsExactlyInAnyOrder(page(1), page(2), page(4), page(5));
        assertThat(web.requestedUrls()).as("no request for the new pages").doesNotContain(page(6), page(7), page(8),
            page(9), page(1));
        assertThat(crawl.passComplete()).isTrue();
    }

    @Test
    void aFeedOfAFullSourceRefreshesItsCardsAndDropsTheNewItems() {
        // The Всі. Свої feed comes in one request: the cap filters what is stored.
        List<PublishedImport> published = List.of(new PublishedImport("A", null, LAST_PASS),
            new PublishedImport("B", null, LAST_PASS));
        Crawl crawl = Crawl.fresh().startedAt(PASS_START, true).withCap(2, published);

        for (String id : List.of("A", "N1", "B", "N2")) {
            crawl.store(item(id, true), "https://vsisvoi.ua/" + id, null);
        }

        assertThat(crawl.read()).extracting(read -> read.item().externalId()).containsExactly("A", "B");
        assertThat(crawl.capReached()).isTrue();
    }

    @Test
    void aCardGoneFromTheSiteFreesItsPlaceOnlyAfterTheWholeWalk() {
        // B is not in the feed any more: the source is not "full and seen", the pass goes on to the
        // end (where B is hidden), and the next run has room for one new item.
        List<PublishedImport> published = List.of(new PublishedImport("A", null, LAST_PASS),
            new PublishedImport("B", null, LAST_PASS));
        Crawl crawl = Crawl.fresh().startedAt(PASS_START, true).withCap(2, published);

        crawl.store(item("A", true), "https://vsisvoi.ua/A", null);
        crawl.store(item("N1", true), "https://vsisvoi.ua/N1", null);

        assertThat(crawl.capReached()).as("B not seen yet").isFalse();
        assertThat(crawl.read()).extracting(read -> read.item().externalId()).containsExactly("A");
    }

    @Test
    void unavailableNewItemsTakeNoRoom() {
        Crawl crawl = firstPass(1);

        crawl.store(item("sold-out", false), "https://vsisvoi.ua/sold-out", null);
        crawl.store(item("N1", true), "https://vsisvoi.ua/N1", null);
        crawl.store(item("N2", true), "https://vsisvoi.ua/N2", null);

        assertThat(crawl.read()).extracting(read -> read.item().externalId()).containsExactly("sold-out", "N1");
    }

    // ---------- Shopify: the fetcher's stop condition ends the page loop ----------

    static final URI GUNIA = URI.create("https://guniaproject.com.ua");
    static final String SHOPIFY = "https://guniaproject.com.ua/products.json?limit=250";
    static final String SHOPIFY_PAGE = "https://guniaproject.com.ua/products.json?limit=250&page=";

    private static String shirts(int from, int count) {
        return IntStream.range(from, from + count).mapToObj(i -> """
            {"id": %d, "title": "Сорочка %d", "handle": "shirt-%d", "product_type": "Сорочки",
             "variants": [{"id": %d, "price": "4900.00", "available": true}],
             "images": [{"src": "https://cdn.shopify.com/s/files/shirt-%d.jpg"}]}""".formatted(i, i, i, i, i))
            .collect(Collectors.joining(",", "{\"products\": [", "]}"));
    }

    @Test
    void aShopifySourceStopsAskingForPagesOnceItIsFull() throws IOException {
        web.page(SHOPIFY, "application/json", shirts(1, 250))
            .page(SHOPIFY_PAGE + 2, "application/json", shirts(251, 250))
            .page(SHOPIFY_PAGE + 3, "application/json", shirts(501, 250));
        Crawl crawl = firstPass(300);

        GenericSiteImporter.demoSource("gunia", GUNIA, "Gunia Project")
            .crawl(fetcher("guniaproject.com.ua", 100, crawl), crawl);

        assertThat(crawl.read()).hasSize(300);
        assertThat(crawl.passComplete()).isTrue();
        assertThat(crawl.capped()).isTrue();
        assertThat(web.requestedUrls()).contains(SHOPIFY, SHOPIFY_PAGE + 2).doesNotContain(SHOPIFY_PAGE + 3);
    }

    @Test
    void theStopConditionCanBeRemovedForTheStockCheck() {
        PoliteFetcher fetcher = web.fetcher("andretan.ua", 100);
        fetcher.stopWhen(() -> true);
        assertThat(fetcher.hasRequestBudget()).isFalse();

        fetcher.stopWhen(null);
        assertThat(fetcher.hasRequestBudget()).isTrue();
    }

    static ImportedItem item(String externalId, boolean available) {
        return new ImportedItem(externalId, "Test Brand", "Товар " + externalId, 1000,
            "https://cdn.example.com/" + externalId + ".jpg", "https://shop.example.com/" + externalId, available,
            List.of(new ProductSize("M", available)), List.of(new ProductColor("чорний", "#1A1A1A")), null,
            "Опис " + externalId);
    }
}
