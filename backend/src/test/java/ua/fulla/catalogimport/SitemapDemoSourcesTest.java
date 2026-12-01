package ua.fulla.catalogimport;

import static org.assertj.core.api.Assertions.assertThat;

import java.io.IOException;
import java.net.URI;
import java.util.List;
import java.util.Map;
import org.junit.jupiter.api.Test;

/**
 * Single-brand demo sources (ADR-0014) read by {@link GenericSiteImporter} from a sitemap: Gepur
 * (its product sitemap is {@code /xml/sitemap_uk.xml}, named in robots.txt; {@code /sitemap.xml}
 * only redirects) and Mamakazala (WordPress, the newest {@code lastmod} first). The Gepur pages are
 * trimmed copies from 30.11.2026; nothing here touches the network.
 */
class SitemapDemoSourcesTest {

    static final URI GEPUR = URI.create("https://gepur.com");
    static final String GEPUR_SITEMAP = "https://gepur.com/xml/sitemap_uk.xml";
    static final String TROUSERS = "https://gepur.com/uk/product/bryuki-28433";
    static final String SOLD_OUT_DRESS = "https://gepur.com/uk/product/plate-30246";

    final FakeWeb web = new FakeWeb();

    @Test
    void gepurIsReadFromTheConfiguredSitemapPath() throws IOException {
        web.page(GEPUR_SITEMAP, "text/xml", urlset(SOLD_OUT_DRESS, TROUSERS))
            .page(SOLD_OUT_DRESS, "text/html; charset=utf-8", Fixtures.text("gepur-product-sold-out.html"))
            .page(TROUSERS, "text/html; charset=utf-8", Fixtures.text("gepur-product.html"));

        List<ImportedItem> items = crawl();

        ImportedItem trousers = items.stream().filter(i -> i.externalId().equals("/uk/product/bryuki-28433"))
            .findFirst().orElseThrow();
        assertThat(trousers.brandName()).isEqualTo("Gepur");
        assertThat(trousers.name()).isEqualTo("Класичні штани-палаццо");
        assertThat(trousers.priceUah()).isEqualTo(1899);
        assertThat(trousers.photoUrl()).startsWith("https://img.gepur.com/products/30000/28433/");
        assertThat(trousers.available()).isTrue();
        assertThat(web.requestedUrls()).contains(GEPUR_SITEMAP).doesNotContain("https://gepur.com/sitemap.xml");
    }

    @Test
    void soldOutPagesAreStoredTooSoTheirCardsGetTheirSizesAndGoToDraft() throws IOException {
        // The whole catalogue (ADR-0014, addendum 2026-12-01): no slots to save, every page counts.
        web.page(GEPUR_SITEMAP, "text/xml", urlset(SOLD_OUT_DRESS, TROUSERS))
            .page(SOLD_OUT_DRESS, "text/html", Fixtures.text("gepur-product-sold-out.html"))
            .page(TROUSERS, "text/html", Fixtures.text("gepur-product.html"));

        assertThat(crawl()).extracting(ImportedItem::externalId, ImportedItem::available).containsExactlyInAnyOrder(
            org.assertj.core.groups.Tuple.tuple("/uk/product/plate-30246", false),
            org.assertj.core.groups.Tuple.tuple("/uk/product/bryuki-28433", true));
    }

    @Test
    void theSameSkuOrCanonicalUrlUnderAnotherAddressIsReadOnce() throws IOException {
        String copy = "https://gepur.com/uk/product/bryuki-28433-copy";
        String otherPath = "https://gepur.com/uk/product/bryuki-new";
        web.page(GEPUR_SITEMAP, "text/xml", urlset(TROUSERS, copy, otherPath))
            .page(TROUSERS, "text/html", Fixtures.text("gepur-product.html"))
            // Another URL whose canonical link is the first page.
            .page(copy, "text/html", Fixtures.text("gepur-product.html"))
            // Another page and canonical, but the same SKU 28433.
            .page(otherPath, "text/html", Fixtures.text("gepur-product.html")
                .replace("<link rel=\"canonical\" href=\"" + TROUSERS + "\">",
                    "<link rel=\"canonical\" href=\"" + otherPath + "\">"));

        assertThat(crawl()).extracting(ImportedItem::externalId).containsExactly("/uk/product/bryuki-28433");
    }

    @Test
    void mamakazalaSitemapIsReadNewestFirst() {
        List<String> urls = List.of("https://mamakazala.com.ua/product/rolltop/",
            "https://mamakazala.com.ua/product/futbolka-rubikon/", "https://mamakazala.com.ua/product/shtany/",
            "https://mamakazala.com.ua/product/no-date/");
        Map<String, String> lastmods = Map.of(
            urls.get(0), "2021-06-01T10:00:00+03:00",
            urls.get(1), "2026-10-20T14:11:42+03:00",
            urls.get(2), "2026-10-20T14:11:42+03:00");

        assertThat(GenericSiteImporter.newestFirst(urls, lastmods)).containsExactly(
            urls.get(1), urls.get(2), urls.get(0), urls.get(3));
    }

    @Test
    void sitemapRemembersTheLastmodOfEachPage() throws IOException {
        GenericSiteImporter.Sitemap sitemap = GenericSiteImporter.Sitemap.parse("""
            <?xml version="1.0" encoding="UTF-8"?>
            <urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9"
                    xmlns:image="http://www.google.com/schemas/sitemap-image/1.1">
              <url><loc>https://mamakazala.com.ua/product/a/</loc><lastmod>2026-10-20T14:11:42+03:00</lastmod>
                <image:image><image:loc>https://mamakazala.com.ua/a.jpg</image:loc></image:image></url>
              <url><loc>https://mamakazala.com.ua/product/b/</loc></url>
            </urlset>""");

        assertThat(sitemap.urls()).containsExactly("https://mamakazala.com.ua/product/a/",
            "https://mamakazala.com.ua/product/b/");
        assertThat(sitemap.lastmods()).containsExactly(
            Map.entry("https://mamakazala.com.ua/product/a/", "2026-10-20T14:11:42+03:00"));
    }

    private static GenericSiteImporter gepur() {
        return GenericSiteImporter.demoSource("gepur", GEPUR, "Gepur", "/xml/sitemap_uk.xml");
    }

    /** One crawl run of the Gepur demo source from the start: the items it read. */
    private List<ImportedItem> crawl() throws IOException {
        Crawl crawl = Crawl.fresh();
        gepur().crawl(fetcher("gepur.com"), crawl);
        return crawl.read().stream().map(Crawl.Read::item).toList();
    }

    private PoliteFetcher fetcher(String domain) throws IOException {
        PoliteFetcher fetcher = web.fetcher(domain, 100);
        fetcher.loadRobots();
        return fetcher;
    }

    private static String urlset(String... urls) {
        StringBuilder xml = new StringBuilder(
            "<?xml version=\"1.0\" encoding=\"UTF-8\"?><urlset xmlns=\"http://www.sitemaps.org/schemas/sitemap/0.9\">");
        for (String url : urls) {
            xml.append("<url><loc>").append(url).append("</loc></url>");
        }
        return xml.append("</urlset>").toString();
    }
}
