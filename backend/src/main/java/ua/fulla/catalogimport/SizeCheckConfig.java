package ua.fulla.catalogimport;

import java.io.IOException;
import java.io.PrintStream;
import java.net.http.HttpClient;
import java.nio.charset.StandardCharsets;
import java.util.List;
import java.util.Optional;
import java.util.UUID;
import org.jsoup.Jsoup;
import org.jsoup.nodes.Document;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.boot.ApplicationRunner;
import org.springframework.boot.SpringApplication;
import org.springframework.boot.context.properties.EnableConfigurationProperties;
import org.springframework.context.ConfigurableApplicationContext;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.context.annotation.Profile;
import org.springframework.core.Ordered;
import org.springframework.core.annotation.Order;
import ua.fulla.products.ImportedSample;
import ua.fulla.products.ProductService;
import ua.fulla.products.ProductSize;

/**
 * The dev size check (ADR-0014), profile {@code size-check} together with {@code dev}: started
 * by {@code npm run size-check}, never by the app. For every source of {@code fulla.import.sources}
 * it takes a few random Published cards, opens their pages on the brand's site with the import's
 * own {@link PoliteFetcher} (robots.txt, ≥ 2 s between requests, the same request cap), reads the
 * sizes the way the page shows them, prints a report of the differences and exits. It only
 * reads: nothing is written to the database.
 */
@Configuration
@Profile("size-check")
@EnableConfigurationProperties(ImportProperties.class)
class SizeCheckConfig {

    private static final long PAGE_MAX_BYTES = 3L * 1024 * 1024;

    /** First of the runners, so the app exits before the dev seed or anything else runs. */
    @Bean
    @Order(Ordered.HIGHEST_PRECEDENCE)
    ApplicationRunner sizeCheckRunner(ImportProperties properties, CatalogSourceRepository sources,
            ProductService products, ConfigurableApplicationContext context,
            @Value("${fulla.size-check.per-source:5}") int perSource,
            @Value("${fulla.size-check.sources:}") List<String> only) {
        return args -> {
            HttpClient client = HttpClient.newBuilder()
                .connectTimeout(PoliteFetcher.TIMEOUT)
                .followRedirects(HttpClient.Redirect.NEVER) // every hop is checked by PoliteFetcher
                .build();
            PrintStream out = new PrintStream(System.out, true, StandardCharsets.UTF_8);
            int count = Math.max(1, Math.min(perSource, 20));
            int[] totals = new int[3]; // cards, cards with differences, unreadable pages
            out.println();
            out.println("=== Звірка розмірів: до " + count + " випадкових опублікованих карток з кожного джерела ===");
            for (ImportProperties.Source source : properties.sources()) {
                if (!only.isEmpty() && !only.contains(source.code())) {
                    continue;
                }
                checkSource(source, properties, sources, products, client, count, out, totals);
            }
            out.println();
            out.printf("Разом: %d карток, з розбіжностями %d, сторінок не прочитано %d%n", totals[0], totals[1], totals[2]);
            System.exit(SpringApplication.exit(context, () -> 0));
        };
    }

    private static void checkSource(ImportProperties.Source source, ImportProperties properties,
            CatalogSourceRepository sources, ProductService products, HttpClient client, int count,
            PrintStream out, int[] totals) {
        String title = source.brandName() == null ? source.code() : source.code() + " (" + source.brandName() + ")";
        out.println();
        out.println("── " + title + " ──");
        Optional<UUID> sourceId = sources.findId(source.code());
        List<ImportedSample> samples = sourceId.map(id -> products.sampleImported(id, count)).orElse(List.of());
        if (samples.isEmpty()) {
            out.println("   немає опублікованих карток (імпорт ще не запускався або все приховано)");
            return;
        }
        PoliteFetcher fetcher = new PoliteFetcher(client, source.uri(), properties.delay(), properties.maxRequests());
        try {
            fetcher.loadRobots();
        } catch (SourceStoppedException e) {
            out.println("   сайт не відповів на robots.txt: " + e.getMessage());
            totals[2] += samples.size();
            return;
        }
        for (ImportedSample sample : samples) {
            totals[0]++;
            List<ProductSize> site;
            String error = null;
            try {
                site = siteSizes(source, fetcher, sample.productUrl());
            } catch (SourceStoppedException e) {
                // 403/429 or a bot challenge: like the import, no more requests to this site now.
                out.println("• " + sample.name() + " — " + sample.productUrl());
                out.println("   сайт зупинив перевірку: " + e.getMessage() + "; решту карток цього джерела пропущено");
                totals[2]++;
                break;
            } catch (IOException | RuntimeException e) {
                site = null;
                error = e.getMessage();
            }
            out.println("• " + sample.name() + " — " + sample.productUrl());
            out.println("    у нас:    " + SizeCheck.format(sample.sizes()));
            out.println("    на сайті: " + SizeCheck.format(site));
            if (site == null) {
                totals[2]++;
                out.println("    ⚠ сторінку не прочитано" + (error == null ? " (404, robots.txt або немає даних про розміри)" : ": " + error));
                continue;
            }
            List<String> differences = SizeCheck.differences(sample.sizes(), site);
            if (differences.isEmpty()) {
                out.println("    ✓ збігається");
            } else {
                totals[1]++;
                differences.forEach(d -> out.println("    ✗ " + d));
            }
        }
        out.println("   запитів до сайту: " + fetcher.requestsMade());
    }

    /** The sizes as the page shows them; null when the page can't be read or says nothing about sizes. */
    static List<ProductSize> siteSizes(ImportProperties.Source source, PoliteFetcher fetcher, String url)
            throws IOException {
        String html = fetcher.getText(url, PAGE_MAX_BYTES);
        if (html == null) {
            return null;
        }
        Document doc = Jsoup.parse(html, url);
        return switch (source.type()) {
            case VSISVOI_FEED -> SizeCheck.vsiSvoiPageSizes(doc);
            case ONE_BY_ONE -> pageSizes(source, JsonLdSitemapImporter.Site.ONE_BY_ONE, html, url);
            case CHER17 -> pageSizes(source, JsonLdSitemapImporter.Site.CHER17, html, url);
            case ANDRE_TAN -> pageSizes(source, JsonLdSitemapImporter.Site.ANDRE_TAN, html, url);
            case GENERIC -> genericSizes(source, fetcher, doc, url);
        };
    }

    private static List<ProductSize> pageSizes(ImportProperties.Source source, JsonLdSitemapImporter.Site site,
            String html, String url) {
        return new JsonLdSitemapImporter(source.code(), source.uri(), source.brandName(), site)
            .parseProduct(html, url).map(ImportedItem::sizes).orElse(null);
    }

    /** JSON-LD variants or the Next.js page data; for a Shopify page without them, its {@code .js}. */
    private static List<ProductSize> genericSizes(ImportProperties.Source source, PoliteFetcher fetcher, Document doc,
            String url) throws IOException {
        List<ProductSize> sizes = JsonLdProducts.parse(doc, url, source.brandName(), GenericSiteImporter.externalIdFor(url))
            .map(ImportedItem::sizes).orElse(null);
        if (sizes != null && !sizes.isEmpty()) {
            return sizes;
        }
        if (url.contains("/products/") && !url.contains("?") && fetcher.hasRequestBudget()) {
            String json = fetcher.getText(url + ".js", PAGE_MAX_BYTES);
            List<ProductSize> shopify = json == null ? null : SizeCheck.shopifyProductJsSizes(json);
            if (shopify != null) {
                return shopify;
            }
        }
        return sizes;
    }
}
