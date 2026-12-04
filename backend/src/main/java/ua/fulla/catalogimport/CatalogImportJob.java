package ua.fulla.catalogimport;

import java.io.IOException;
import java.net.http.HttpClient;
import java.time.Duration;
import java.util.List;
import java.util.UUID;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.scheduling.annotation.Scheduled;

/**
 * Runs the importers: shortly after start, then every check interval. The database gate (T-18)
 * makes a source actually run at most once per {@code fulla.import.continue-interval} while its
 * pass over the catalogue goes on, and once per {@code fulla.import.min-run-interval} (6 h by
 * default) after it — never more often than every 10 min, also across restarts. Each run has a
 * budget of requests and time; the next run goes on where it stopped (ADR-0014, addendum
 * 2026-12-01) until the source has {@code max-products-per-source} Published cards (addendum
 * 2026-12-02). Sources run one after another; an error in one source never stops the others.
 */
class CatalogImportJob {

    private static final Logger log = LoggerFactory.getLogger(CatalogImportJob.class);

    private final List<CatalogImporter> importers;
    private final CatalogSyncService sync;
    private final ImportProperties properties;
    private final HttpClient httpClient;
    /** Whether a photo URL opens as an image ({@link PhotoCheck#isImage}); tests pass their own. */
    private final java.util.function.Predicate<String> photoOpens;

    CatalogImportJob(List<CatalogImporter> importers, CatalogSyncService sync, ImportProperties properties,
            HttpClient httpClient) {
        this(importers, sync, properties, httpClient, url -> true);
    }

    CatalogImportJob(List<CatalogImporter> importers, CatalogSyncService sync, ImportProperties properties,
            HttpClient httpClient, java.util.function.Predicate<String> photoOpens) {
        this.importers = List.copyOf(importers);
        this.sync = sync;
        this.properties = properties;
        this.httpClient = httpClient;
        this.photoOpens = photoOpens;
    }

    /**
     * The photo check of a run: a photo is opened only when the card is new or its photo URL
     * changed (a Published card's stored photo was checked before), at most 64 bytes
     * ({@link PhotoCheck}), with the source's pause before each check.
     */
    private java.util.function.Predicate<ImportedItem> photoCheck(UUID sourceId) {
        java.util.Map<String, String> shown = sync.publishedPhotos(sourceId);
        return item -> {
            if (item.photoUrl() != null && item.photoUrl().equals(shown.get(item.externalId()))) {
                return true;
            }
            try {
                Thread.sleep(properties.delay().toMillis());
            } catch (InterruptedException e) {
                Thread.currentThread().interrupt();
                return true; // stopping: store as before rather than hide by mistake
            }
            return item.photoUrl() != null && photoOpens.test(item.photoUrl());
        };
    }

    @Scheduled(initialDelayString = "${fulla.import.initial-delay:PT10S}",
               fixedDelayString = "${fulla.import.check-interval:PT30M}")
    void runDueSources() {
        for (CatalogImporter importer : importers) {
            try {
                runSource(importer);
            } catch (RuntimeException e) {
                log.error("Import of {} failed", importer.code(), e);
            }
        }
        sync.logGenderCounts();
    }

    /** The configured importers, in order (the dev commands pick theirs by code). */
    List<CatalogImporter> importers() {
        return importers;
    }

    RunStatus runSource(CatalogImporter importer) {
        String code = importer.code();
        UUID sourceId = sync.registerSource(code, importer.baseUrl().toString(), importer.marketplaceName());
        // Like marketplace_name: follows the config on every start, also when the run is skipped.
        sync.saveLogoBackground(code, logoBackground(code));
        // A logo set by hand (logo-url) also follows the config on every start: no re-import.
        String configuredLogo = configuredLogoUrl(code);
        if (configuredLogo != null) {
            sync.saveConfiguredLogo(code, configuredLogo);
        }
        // A one-gender brand (default-gender): its stored cards follow at once, new ones on import.
        sync.useDefaultGender(code, defaultGender(code));
        // While a pass over the catalogue goes on, the next part comes sooner than an update.
        CrawlState state = sync.crawlState(code).orElseThrow();
        Duration minInterval = state.passInProgress() ? properties.continueInterval() : properties.minRunInterval();
        if (!sync.claimRun(code, minInterval)) {
            log.info("Import of {} skipped: it already ran in the last {} min", code, minInterval.toMinutes());
            return null;
        }
        PoliteFetcher fetcher = new PoliteFetcher(httpClient, importer.baseUrl(), properties.delay(),
            properties.maxRequests()).withTimeBudget(properties.maxRunDuration());
        RunStatus status;
        try {
            fetcher.loadRobots();
        } catch (SourceStoppedException e) {
            log.warn("Import of {} skipped: {}", code, e.getMessage());
            sync.finishRun(code, RunStatus.SKIPPED);
            return RunStatus.SKIPPED;
        }
        // The logo first: a source with many products may use up the request cap on its pages,
        // and its brand tile would then never get a logo. A logo found is stored even if the
        // product crawl fails later; a 403/429 on the home page stops the source like on any
        // other page (no product fetch). No search when the config sets logo-url.
        SiteLogo.Logo logo = SiteLogo.Logo.NONE;
        try {
            if (configuredLogo == null) {
                logo = readLogo(importer, fetcher);
            }
            // The cap per source (ADR-0014, addendum 2026-12-02): one place for every importer type,
            // the source's own value from max-products-per-source-overrides first (0 = no cap).
            // Once the source is full, the fetcher sends no more requests and the pass is done.
            Crawl crawl = sync.beginCrawl(code, state, properties.maxProductsPerSource(code));
            fetcher.stopWhen(crawl::capReached);
            try {
                importer.crawl(fetcher, crawl);
            } finally {
                fetcher.stopWhen(null); // the stock check below only reads the source's own cards
            }
            status = sync.applyCrawl(code, crawl, photoCheck(sourceId));
        } catch (Exception e) {
            log.warn("Import of {} failed: {}", code, e.getMessage());
            status = RunStatus.FAILED;
        }
        if (logo.url() != null) {
            sync.saveLogo(importer.code(), logo);
        }
        if (status != RunStatus.FAILED && importer.readsStockPages()) {
            checkStock(importer, fetcher, sourceId);
        }
        sync.finishRun(code, status);
        log.info("Import of {} finished: {} after {} requests", code, status, fetcher.requestsMade());
        return status;
    }

    /** A product page's size of at most this many bytes, like the sitemap sources' pages. */
    static final long STOCK_PAGE_MAX_BYTES = 3L * 1024 * 1024;

    /**
     * Low stock per size (ADR-0014, addendum 2026-12-02 (3)): with the requests and time left in
     * this run's budget, reads the product pages of the source's Published cards — never checked
     * first, then the oldest — and stores the number of items left per size the page states
     * (none = many or unknown). Politeness as for every request (robots.txt, ≥ 2 s per host); a
     * 403/429 ends the check, never the run. The run's status doesn't change.
     */
    private void checkStock(CatalogImporter importer, PoliteFetcher fetcher, java.util.UUID sourceId) {
        int left = properties.maxRequests() - fetcher.requestsMade();
        if (left <= 0 || !fetcher.hasRequestBudget()) {
            return;
        }
        int checked = 0;
        int low = 0;
        for (ua.fulla.products.StockCandidate card : sync.stockCandidates(sourceId, left)) {
            if (!fetcher.hasRequestBudget()) {
                break;
            }
            try {
                String html = fetcher.getText(card.productUrl(), STOCK_PAGE_MAX_BYTES);
                java.util.Map<String, Integer> stock = html == null ? null : importer.stockFromPage(html);
                java.util.List<ua.fulla.products.ProductSize> sizes = withStock(card.sizes(), stock);
                sync.saveStock(card.id(), sizes);
                checked++;
                low += (int) sizes.stream().filter(size -> size.quantity() != null).count();
            } catch (SourceStoppedException e) {
                log.warn("Stock check of {} stopped: {}", importer.code(), e.getMessage());
                break;
            } catch (java.io.IOException | RuntimeException e) {
                log.info("Stock of {} not read: {}", card.productUrl(), e.getMessage());
            }
        }
        log.info("Stock check of {}: {} product pages, {} sizes with a count", importer.code(), checked, low);
    }

    /**
     * The card's sizes with the page's counts: an in-stock size gets the number the page states
     * (matched by label, any case), else none; sold-out sizes never carry one. A page that
     * couldn't be read ({@code stock} null) clears the counts: they are not known any more.
     */
    static java.util.List<ua.fulla.products.ProductSize> withStock(
            java.util.List<ua.fulla.products.ProductSize> sizes, java.util.Map<String, Integer> stock) {
        java.util.Map<String, Integer> byLabel = new java.util.HashMap<>();
        if (stock != null) {
            stock.forEach((label, count) -> byLabel.put(label.strip().toLowerCase(java.util.Locale.ROOT), count));
        }
        return sizes.stream().map(size -> {
            Integer count = size.available() ? byLabel.get(size.label().strip().toLowerCase(java.util.Locale.ROOT))
                : null;
            return new ua.fulla.products.ProductSize(size.label(), size.available(), count);
        }).toList();
    }

    /** {@code default-gender} of the config entry with this code; null when there is none. */
    private ua.fulla.products.ProductGender defaultGender(String code) {
        return properties.sources().stream().filter(source -> source.code().equals(code))
            .map(ImportProperties.Source::defaultGender).filter(java.util.Objects::nonNull).findFirst()
            .orElse(null);
    }

    /** {@code logo-url} of the config entry with this code; null when there is none. */
    private String configuredLogoUrl(String code) {
        return properties.sources().stream().filter(source -> source.code().equals(code))
            .map(ImportProperties.Source::logoUrl).filter(java.util.Objects::nonNull).findFirst()
            .orElse(null);
    }

    /** {@code logo-background} of the config entry with this code; light when there is none. */
    private String logoBackground(String code) {
        return properties.sources().stream().filter(source -> source.code().equals(code))
            .map(ImportProperties.Source::logoBackground).findFirst()
            .orElse(ImportProperties.LOGO_BACKGROUND_DEFAULT);
    }

    /**
     * The home page and its logo candidates (SiteLogo): the first PNG/JPEG/WEBP that passes is
     * downloaded for the brand tile, through this run's fetcher (the source host only, robots.txt,
     * pauses, request cap). An error here doesn't change the run's status, and a page without a
     * logo keeps the last one found. A {@link SourceStoppedException} on the home page (403, 429,
     * bot challenge) is not swallowed: it stops the whole run of the source.
     */
    private SiteLogo.Logo readLogo(CatalogImporter importer, PoliteFetcher fetcher) {
        if (!fetcher.hasRequestBudget()) {
            return SiteLogo.Logo.NONE;
        }
        try {
            SiteLogo.Logo logo = SiteLogo.fetch(fetcher, importer.baseUrl(), SiteLogo.loaderOf(fetcher));
            log.info("Logo of {}: {}", importer.code(), logo.imageUrl() != null
                ? "stored " + logo.imageUrl() : logo.svgUrl() != null ? "SVG " + logo.svgUrl() : "none found");
            return logo;
        } catch (SourceStoppedException e) {
            throw e;
        } catch (IOException | RuntimeException e) {
            log.warn("Logo of {} not read: {}", importer.code(), e.getMessage());
            return SiteLogo.Logo.NONE;
        }
    }
}
