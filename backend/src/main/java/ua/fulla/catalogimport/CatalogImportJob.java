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
 * 2026-12-01). Sources run one after another; an error in one source never stops the others.
 */
class CatalogImportJob {

    private static final Logger log = LoggerFactory.getLogger(CatalogImportJob.class);

    private final List<CatalogImporter> importers;
    private final CatalogSyncService sync;
    private final ImportProperties properties;
    private final HttpClient httpClient;

    CatalogImportJob(List<CatalogImporter> importers, CatalogSyncService sync, ImportProperties properties,
            HttpClient httpClient) {
        this.importers = List.copyOf(importers);
        this.sync = sync;
        this.properties = properties;
        this.httpClient = httpClient;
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
        // and its brand tile would then never get a logo. Stored only if the run doesn't fail;
        // a 403/429 on the home page stops the source like on any other page (no product fetch).
        String logo = null;
        try {
            logo = readLogo(importer, fetcher);
            Crawl crawl = sync.beginCrawl(code, state);
            importer.crawl(fetcher, crawl);
            status = sync.applyCrawl(code, crawl);
        } catch (Exception e) {
            log.warn("Import of {} failed: {}", code, e.getMessage());
            status = RunStatus.FAILED;
        }
        if (status != RunStatus.FAILED && logo != null) {
            sync.saveLogo(importer.code(), logo);
        }
        sync.finishRun(code, status);
        log.info("Import of {} finished: {} after {} requests", code, status, fetcher.requestsMade());
        return status;
    }

    /** {@code logo-background} of the config entry with this code; light when there is none. */
    private String logoBackground(String code) {
        return properties.sources().stream().filter(source -> source.code().equals(code))
            .map(ImportProperties.Source::logoBackground).findFirst()
            .orElse(ImportProperties.LOGO_BACKGROUND_DEFAULT);
    }

    /**
     * One polite request for the home page, whose logo URL is stored for the brand tile
     * (ADR-0015). Never copies the image; an error here doesn't change the run's status, and a
     * page without a logo (null) keeps the last one found. A {@link SourceStoppedException}
     * (403, 429, bot challenge) is not swallowed: it stops the whole run of the source.
     */
    private String readLogo(CatalogImporter importer, PoliteFetcher fetcher) {
        if (!fetcher.hasRequestBudget()) {
            return null;
        }
        try {
            return SiteLogo.fetch(fetcher, importer.baseUrl());
        } catch (SourceStoppedException e) {
            throw e;
        } catch (IOException | RuntimeException e) {
            log.warn("Logo of {} not read: {}", importer.code(), e.getMessage());
            return null;
        }
    }
}
