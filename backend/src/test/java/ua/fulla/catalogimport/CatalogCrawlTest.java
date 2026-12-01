package ua.fulla.catalogimport;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import java.io.IOException;
import java.net.URI;
import java.net.http.HttpRequest;
import java.time.Duration;
import java.time.Instant;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.stream.Collectors;
import java.util.stream.IntStream;
import org.junit.jupiter.api.Test;
import ua.fulla.catalogimport.JsonLdSitemapImporter.Site;
import ua.fulla.products.ImportedPage;

/**
 * The whole-catalogue walk of the demo import (ADR-0014, addendum 2026-12-01) without a database:
 * the cursor, the budget of a run, new and changed pages first, unchanged pages without a request,
 * conditional requests and the stop on 403/429. Generated pages, no network.
 */
class CatalogCrawlTest {

    static final URI HOME = URI.create("https://andretan.ua");
    static final JsonLdSitemapImporter ANDRE_TAN = new JsonLdSitemapImporter("andretan", HOME, "Andre Tan", Site.ANDRE_TAN);
    static final String SITEMAP = "https://andretan.ua/sitemap.xml";

    final FakeWeb web = new FakeWeb();

    /** Product pages 01…count (zero-padded, so URL order = number order), with these lastmods. */
    private void site(int count, Map<Integer, String> lastmods) {
        String urls = IntStream.rangeClosed(1, count).mapToObj(i -> "<url><loc>" + page(i) + "</loc>"
                + (lastmods.containsKey(i) ? "<lastmod>" + lastmods.get(i) + "</lastmod>" : "") + "</url>")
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

    private void site(int count) {
        site(count, Map.of());
    }

    static String page(int i) {
        return "https://andretan.ua/products/suknia-%02d".formatted(i);
    }

    private PoliteFetcher fetcher(int maxRequests) {
        PoliteFetcher fetcher = web.fetcher("andretan.ua", maxRequests);
        fetcher.loadRobots();
        return fetcher;
    }

    private static List<String> pagesRead(Crawl crawl) {
        return crawl.read().stream().map(Crawl.Read::pageUrl).toList();
    }

    // ---------- cursor and budget ----------

    @Test
    void theRequestBudgetStopsTheRunAndTheNextRunGoesOnWhereItStopped() throws IOException {
        site(30);
        // robots.txt + sitemap + 10 pages.
        PoliteFetcher first = fetcher(12);
        Crawl run1 = Crawl.fresh();
        ANDRE_TAN.crawl(first, run1);

        assertThat(first.requestsMade()).isLessThanOrEqualTo(12);
        assertThat(pagesRead(run1)).containsExactlyElementsOf(IntStream.rangeClosed(1, 10).mapToObj(CatalogCrawlTest::page).toList());
        assertThat(run1.passComplete()).isFalse();
        assertThat(run1.nextCursor()).isEqualTo("sitemap|" + page(10));

        Crawl run2 = new Crawl(run1.nextCursor(), null, Map.of(), null, null);
        ANDRE_TAN.crawl(fetcher(100), run2);

        assertThat(pagesRead(run2)).as("from page 11 on, nothing read twice")
            .containsExactlyElementsOf(IntStream.rangeClosed(11, 30).mapToObj(CatalogCrawlTest::page).toList());
        assertThat(run2.passComplete()).isTrue();
        assertThat(run2.nextCursor()).as("the next pass starts from the beginning").isNull();
    }

    @Test
    void theTimeBudgetStopsTheRunToo() throws IOException {
        site(40);
        // 100 ms between requests and 350 ms for the run: a few pages, then the cursor.
        PoliteFetcher fetcher = web.demoFetcher("https://andretan.ua", 1000, Duration.ofMillis(100));
        fetcher.loadRobots();
        fetcher.withTimeBudget(Duration.ofMillis(350));
        Crawl crawl = Crawl.fresh();

        ANDRE_TAN.crawl(fetcher, crawl);

        assertThat(crawl.read()).hasSizeLessThan(40);
        assertThat(crawl.passComplete()).isFalse();
        assertThat(crawl.nextCursor()).startsWith("sitemap|");
    }

    @Test
    void noRequestIsSentOnceTheTimeIsUp() throws InterruptedException {
        PoliteFetcher fetcher = fetcher(100).withTimeBudget(Duration.ofNanos(1));
        Thread.sleep(2);

        assertThat(fetcher.hasRequestBudget()).isFalse();
        assertThatThrownBy(() -> fetcher.getText(page(1), 1000)).isInstanceOf(IOException.class)
            .hasMessageContaining("Time budget");
    }

    // ---------- updates ----------

    @Test
    void aKnownPageWithTheSameLastmodIsNotFetchedAgain() throws IOException {
        site(3, Map.of(1, "2026-11-01", 2, "2026-11-02", 3, "2026-11-03"));
        Map<String, ImportedPage> known = Map.of(
            page(1), new ImportedPage(page(1), "2026-11-01", Instant.parse("2026-11-05T00:00:00Z")),
            page(2), new ImportedPage(page(2), "2026-10-01", Instant.parse("2026-11-05T00:00:00Z")));
        Crawl crawl = new Crawl(null, null, known, null, null);

        ANDRE_TAN.crawl(fetcher(100), crawl);

        assertThat(web.requestedUrls()).doesNotContain(page(1)).contains(page(2), page(3));
        assertThat(crawl.unchangedPages()).containsExactly(page(1));
        assertThat(pagesRead(crawl)).containsExactly(page(2), page(3));
        assertThat(crawl.read()).filteredOn(r -> r.pageUrl().equals(page(2))).extracting(Crawl.Read::lastmod)
            .containsExactly("2026-11-02");
    }

    @Test
    void afterACompletePassNewAndChangedPagesAreReadFirstNewestFirst() throws IOException {
        // 1: known, unchanged; 2: new since the last pass; 3: known, changed (newest); 4: old, never imported.
        site(4, Map.of(1, "2026-10-01", 2, "2026-11-20", 3, "2026-11-25", 4, "2026-09-01"));
        Map<String, ImportedPage> known = Map.of(
            page(1), new ImportedPage(page(1), "2026-10-01", Instant.parse("2026-11-10T00:00:00Z")),
            page(3), new ImportedPage(page(3), "2026-10-15", Instant.parse("2026-11-10T00:00:00Z")));
        Crawl crawl = new Crawl(null, Instant.parse("2026-11-10T00:00:00Z"), known, null, null);

        ANDRE_TAN.crawl(fetcher(100), crawl);

        List<String> pages = web.requestedUrls().stream().filter(u -> u.contains("/products/")).toList();
        assertThat(pages).as("changed 3, new 2, then the walk: 1 unchanged (no request), 4")
            .containsExactly(page(3), page(2), page(4));
        assertThat(crawl.passComplete()).isTrue();
    }

    @Test
    void aKnownPageWithoutLastmodIsAskedIfModifiedSinceItsLastSync() throws IOException {
        site(2);
        web.status(page(1), 304);
        Map<String, ImportedPage> known = Map.of(
            page(1), new ImportedPage(page(1), null, Instant.parse("2026-11-30T10:00:00Z")));
        Crawl crawl = new Crawl(null, null, known, null, null);

        ANDRE_TAN.crawl(fetcher(100), crawl);

        HttpRequest asked = web.requests().stream().filter(r -> r.uri().toString().equals(page(1))).findFirst().orElseThrow();
        assertThat(asked.headers().firstValue("If-Modified-Since")).contains("Mon, 30 Nov 2026 10:00:00 GMT");
        assertThat(crawl.unchangedPages()).containsExactly(page(1));
        assertThat(pagesRead(crawl)).containsExactly(page(2));
    }

    @Test
    void aGonePageIsNeitherReadNorSeenSoThePassEndHidesItsCard() throws IOException {
        site(3);
        web.status(page(2), 404);
        Crawl crawl = Crawl.fresh();

        ANDRE_TAN.crawl(fetcher(100), crawl);

        assertThat(pagesRead(crawl)).containsExactly(page(1), page(3));
        assertThat(crawl.unchangedPages()).isEmpty();
        assertThat(crawl.passComplete()).isTrue();
        assertThat(crawl.clean()).as("a 404 is an answer, not a failure").isTrue();
    }

    // ---------- politeness ----------

    @Test
    void a429StopsTheRunAtOnceKeepsTheCursorAndMakesThePassHideNothing() throws IOException {
        site(5);
        web.status(page(3), 429);
        Crawl crawl = Crawl.fresh();

        ANDRE_TAN.crawl(fetcher(100), crawl);

        assertThat(web.requestedUrls()).as("nothing after the 429").doesNotContain(page(4), page(5));
        assertThat(pagesRead(crawl)).containsExactly(page(1), page(2));
        assertThat(crawl.nextCursor()).isEqualTo("sitemap|" + page(2));
        assertThat(crawl.passComplete()).isFalse();
        assertThat(crawl.clean()).isFalse();
    }

    @Test
    void a403OnTheSitemapStopsTheSource() {
        web.status(SITEMAP, 403);

        assertThatThrownBy(() -> ANDRE_TAN.crawl(fetcher(100), Crawl.fresh())).isInstanceOf(SourceStoppedException.class);
    }

    @Test
    void twoFetchersOfOneHostKeepThePauseBetweenAllTheirRequests() throws IOException {
        site(4);
        Duration delay = Duration.ofMillis(150);
        PoliteFetcher a = web.demoFetcher("https://andretan.ua", 100, delay);
        PoliteFetcher b = web.demoFetcher("https://andretan.ua", 100, delay);
        a.loadRobots();
        b.loadRobots();
        List<Long> starts = new ArrayList<>();
        long begin = System.nanoTime();
        for (int i = 1; i <= 4; i++) {
            (i % 2 == 0 ? b : a).getText(page(i), 100_000);
            starts.add((System.nanoTime() - begin) / 1_000_000);
        }

        // The two robots.txt came before `begin`; each of the 4 pages waits ≥ 150 ms after the
        // request before it, whichever fetcher sent that one: ≥ 600 ms.
        assertThat(starts.getLast()).isGreaterThanOrEqualTo(4 * 150 - 10);
        assertThat(web.requests()).allSatisfy(r ->
            assertThat(r.headers().firstValue("User-Agent")).contains(PoliteFetcher.USER_AGENT));
    }

    // ---------- Всі. Свої ----------

    static final String FEED = "https://vsisvoi.ua/facebook-feed.xml";

    @Test
    void theWholeFeedIsOnePassAndItsValidatorsMakeTheNextRequestConditional() throws IOException {
        web.answer(FEED, 200, Map.of("content-type", List.of("text/xml"), "etag", List.of("W/\"v1\""),
            "last-modified", List.of("Tue, 01 Dec 2026 05:02:51 GMT")), Fixtures.text("vsisvoi-feed-split-groups.xml"));
        VsiSvoiFeedImporter vsisvoi = new VsiSvoiFeedImporter(URI.create("https://vsisvoi.ua"));
        PoliteFetcher fetcher = web.fetcher("vsisvoi.ua", 100);
        fetcher.loadRobots();
        Crawl run1 = Crawl.fresh();

        vsisvoi.crawl(fetcher, run1);

        assertThat(run1.read()).as("every product, no cap per collection").hasSize(4);
        assertThat(run1.passComplete()).isTrue();
        assertThat(run1.newListingEtag()).isEqualTo("W/\"v1\"");

        web.status(FEED, 304);
        Crawl run2 = new Crawl(null, Instant.now(), Map.of(), run1.newListingEtag(), run1.newListingLastModified());
        vsisvoi.crawl(fetcher, run2);

        HttpRequest last = web.requests().getLast();
        assertThat(last.headers().firstValue("If-None-Match")).contains("W/\"v1\"");
        assertThat(last.headers().firstValue("If-Modified-Since")).contains("Tue, 01 Dec 2026 05:02:51 GMT");
        assertThat(run2.listingUnchanged()).isTrue();
        assertThat(run2.read()).isEmpty();
        assertThat(run2.passComplete()).isTrue();
    }

    @Test
    void lastmodsAreReadAsDatesOrDateTimes() {
        assertThat(SitemapCrawl.instant("2026-11-26")).isEqualTo(Instant.parse("2026-11-26T00:00:00Z"));
        assertThat(SitemapCrawl.instant("2026-02-17T14:36:03+02:00")).isEqualTo(Instant.parse("2026-02-17T12:36:03Z"));
        assertThat(SitemapCrawl.instant("someday")).isEqualTo(Instant.EPOCH);
    }
}
