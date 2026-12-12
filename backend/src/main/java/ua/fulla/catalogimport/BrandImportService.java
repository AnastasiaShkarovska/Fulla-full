package ua.fulla.catalogimport;

import java.io.IOException;
import java.net.URI;
import java.util.ArrayList;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Set;
import java.util.UUID;
import java.util.concurrent.Executor;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.RejectedExecutionException;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.boot.context.event.ApplicationReadyEvent;
import org.springframework.context.event.EventListener;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import ua.fulla.brandprofile.BrandProfile;
import ua.fulla.brandprofile.BrandProfileService;
import ua.fulla.common.ApiException;
import ua.fulla.common.ErrorCode;
import ua.fulla.common.SiteDomain;
import ua.fulla.images.ImageService;
import ua.fulla.products.BrandImportedCard;
import ua.fulla.products.ProductService;

/**
 * Brand site import (ADR-0017): starts a run (at most one per brand per 10 min), runs it in the
 * background, stores the items as the brand's Draft cards through {@link ProductService} and
 * keeps the state in {@code brand_imports}. The import never publishes.
 */
@Service
class BrandImportService {

    private static final Logger log = LoggerFactory.getLogger(BrandImportService.class);
    /** How many brands one scheduler pass refreshes at most. */
    static final int REFRESH_BATCH = 20;

    private final BrandImportRepository repository;
    private final BrandProfileService profiles;
    private final ProductService products;
    private final SiteFetcherFactory fetchers;
    private final BrandImportProperties properties;
    private final Executor executor;
    private final SiteVerificationPolicy verification;
    private final ImageService images;
    /**
     * {@code fulla.brands.source-logos} (only {@code application-dev.yml}): the site logo is
     * only shown in dev, so only then is the home page read for it (one more polite request).
     */
    private final boolean siteLogos;

    BrandImportService(BrandImportRepository repository, BrandProfileService profiles, ProductService products,
            SiteFetcherFactory fetchers, BrandImportProperties properties, ExecutorService brandImportExecutor,
            SiteVerificationPolicy verification, ImageService images,
            @Value("${fulla.brands.source-logos:false}") boolean siteLogos) {
        this.verification = verification;
        this.images = images;
        this.siteLogos = siteLogos;
        this.repository = repository;
        this.profiles = profiles;
        this.products = products;
        this.fetchers = fetchers;
        this.properties = properties;
        this.executor = brandImportExecutor;
    }

    /** False only in demo mode (profile dev, ADR-0017): then no ownership check before an import. */
    boolean verificationRequired() {
        return verification.required();
    }

    /**
     * The domain an import of this profile may read: the verified one, or in demo mode the
     * domain of {@code websiteUrl}. Null when there is none (no website, or not verified).
     */
    private String importDomain(BrandProfile profile) {
        if (verification.required()) {
            return profile.siteVerified() ? profile.siteDomain() : null;
        }
        return SiteDomain.of(profile.websiteUrl());
    }

    BrandImportState status(UUID brandId) {
        return repository.find(brandId).orElseGet(() -> BrandImportState.idle(brandId));
    }

    /**
     * {@code POST /api/brand/import}: the brand name must be saved (cards need it, T-2), the site
     * verified; then one run is claimed and started in the background. Answers right away.
     */
    BrandImportState requestImport(UUID brandId) {
        BrandProfile profile = profiles.get(brandId);
        if (profile.name() == null) {
            throw new ApiException(HttpStatus.CONFLICT, ErrorCode.PROFILE_INCOMPLETE,
                "Save the brand name before importing");
        }
        if (!verification.required() && profile.websiteUrl() == null) {
            throw new ApiException(HttpStatus.CONFLICT, ErrorCode.SITE_NOT_SET, "Save the brand's website first");
        }
        if (importDomain(profile) == null) {
            // Outside demo mode the ownership check is mandatory (ADR-0017), also for direct API calls.
            throw new ApiException(HttpStatus.FORBIDDEN, ErrorCode.SITE_NOT_VERIFIED,
                "Verify the ownership of the website first");
        }
        if (!repository.claim(brandId, properties.importInterval(), BrandImportProperties.STALE_RUN)) {
            throw new ApiException(HttpStatus.TOO_MANY_REQUESTS, ErrorCode.IMPORT_TOO_FREQUENT,
                "An import of this brand ran less than " + properties.importInterval().toMinutes()
                    + " minutes ago or is still running");
        }
        try {
            executor.execute(() -> runClaimed(brandId));
        } catch (RejectedExecutionException e) {
            repository.finish(brandId, false, null, BrandImportState.Counts.NONE, ErrorCode.IMPORT_FAILED.name());
            throw e;
        }
        return status(brandId);
    }

    /** The automatic sync (ADR-0017): the same claim and import, every {@code sync-interval}. */
    void refreshDue() {
        for (UUID brandId : repository.dueForRefresh(properties.syncEvery(), REFRESH_BATCH,
                verification.required())) {
            if (repository.claim(brandId, properties.syncEvery(), BrandImportProperties.STALE_RUN)) {
                runClaimed(brandId);
            }
        }
    }

    @EventListener(ApplicationReadyEvent.class)
    void failInterruptedRuns() {
        int interrupted = repository.failInterrupted(ErrorCode.IMPORT_FAILED.name());
        if (interrupted > 0) {
            log.info("{} brand imports were interrupted by a restart", interrupted);
        }
    }

    /** Runs an already claimed import and always records its end. */
    void runClaimed(UUID brandId) {
        try {
            run(brandId);
        } catch (RuntimeException e) {
            log.error("Brand import of {} failed", brandId, e);
            repository.finish(brandId, false, null, BrandImportState.Counts.NONE, ErrorCode.IMPORT_FAILED.name());
        }
    }

    private void run(UUID brandId) {
        BrandProfile profile = profiles.get(brandId);
        String domain = importDomain(profile);
        if (domain == null || profile.name() == null) {
            fail(brandId, null, BrandImportState.Counts.NONE, ErrorCode.SITE_NOT_VERIFIED);
            return;
        }
        String host = URI.create(profile.websiteUrl()).getHost();
        // The fetcher's SSRF guards apply in demo mode too; only the ownership check is skipped.
        PoliteFetcher fetcher = fetchers.forSite(domain, host, properties.requestCap());
        String feedUrl = profile.feedUrl();
        PoliteFetcher feedFetcher = fetcher;
        if (feedUrl != null && !SiteDomain.covers(domain, URI.create(feedUrl).getHost())) {
            // A feed on another host (a Prom export, a platform's CDN) only for a verified site,
            // also in demo mode (ADR-0017, addendum 2026-12-02 (4)); otherwise it is not read.
            if (profile.siteVerified()) {
                feedFetcher = fetchers.forExternalFeed(URI.create(feedUrl));
            } else {
                log.info("Brand import of {}: feed on another host ignored, the site is not verified", brandId);
                feedUrl = null;
            }
        }
        FeedValidators validators = status(brandId).feed().validatorsFor(feedUrl);
        ImportBatch batch;
        try {
            fetcher.loadRobots();
            batch = new GenericSiteImporter(fetcher.baseUrl(), feedUrl, profile.name())
                .fetch(fetcher, feedFetcher, validators, properties.productCap());
        } catch (UnsupportedFeedException e) {
            log.info("Brand import of {}: feed format not supported: {}", brandId, e.getMessage());
            fail(brandId, "feed", BrandImportState.Counts.NONE, ErrorCode.FEED_FORMAT_UNSUPPORTED);
            return;
        } catch (SourceStoppedException | IOException e) {
            log.info("Brand import of {}: site unreachable: {}", brandId, e.getMessage());
            fail(brandId, null, BrandImportState.Counts.NONE, ErrorCode.SITE_UNREACHABLE);
            return;
        }
        if (batch.notModified()) {
            // 304: nothing read, nothing re-imported; only the time of the check moves.
            repository.finishNotModified(brandId);
            log.info("Brand import of {}: the feed has not changed", brandId);
            return;
        }
        if (batch.items().isEmpty()) {
            ErrorCode code = batch.method() == null && fetcher.robotsBlocked() > 0
                ? ErrorCode.SITE_ROBOTS_DISALLOWED : ErrorCode.NO_PRODUCTS_FOUND;
            fail(brandId, batch.method(), new BrandImportState.Counts(batch.skipped(), 0, 0, batch.skipped(), 0), code);
            return;
        }
        BrandImportState.Counts counts = apply(brandId, batch);
        if (siteLogos) {
            saveSiteLogo(brandId, siteLogo(fetcher, domain, host, brandId));
        }
        repository.finish(brandId, true, batch.method(), counts, null);
        boolean fromFeed = "feed".equals(batch.method()) || "yml".equals(batch.method());
        repository.saveFeedFetch(brandId, fromFeed ? batch.sourceUrl() : null, batch.validators());
        log.info("Brand import of {} done via {}: {}", brandId, batch.method(), counts);
        products.genderCountsByBrand().forEach(count -> log.info("Gender of Published cards — {}", count));
    }

    /**
     * Stores a batch (ADR-0017): every item is created (as a Draft, only when in stock) or
     * updated (hand-edited fields kept; a «Немає на сайті» card listed again becomes a Draft);
     * sold-out items are hidden; after a complete listing, the brand's imported cards the site
     * no longer lists become «Немає на сайті» (Published ones are unpublished). Never deletes.
     */
    BrandImportState.Counts apply(UUID brandId, ImportBatch batch) {
        Set<String> seen = new LinkedHashSet<>();
        List<String> soldOut = new ArrayList<>();
        int created = 0;
        int updated = 0;
        int unchanged = 0;
        int newSoldOut = 0;
        int refused = 0;
        int skipped = batch.skipped();
        for (ImportedItem item : batch.items()) {
            if (!seen.add(item.externalId())) {
                continue;
            }
            String sourceUrl = batch.sourceUrl() != null ? batch.sourceUrl() : item.productUrl();
            var card = new BrandImportedCard(brandId, item.externalId(), sourceUrl, item.name(), item.priceUah(),
                item.photoUrl(), item.productUrl(), item.sizes(), item.colors(), item.material(), item.description(),
                item.category(), item.gender(), item.oldPriceUah());
            switch (products.storeBrandImported(card, item.available())) {
                case CREATED -> created++;
                case UPDATED -> updated++;
                case UNCHANGED -> unchanged++;
                case NOT_CREATED -> {
                    skipped++;
                    // A new item is not added while sold out; anything else (no brand name) is «other».
                    if (item.available()) {
                        refused++;
                    } else {
                        newSoldOut++;
                    }
                }
            }
            if (!item.available()) {
                soldOut.add(item.externalId());
            }
        }
        int hidden = products.hideBrandImported(brandId, soldOut);
        if (batch.complete()) {
            // only now: an incomplete run never marks anything (like CatalogSyncService)
            hidden += products.markMissingBrandImported(brandId, batch.listedIds());
        }
        int found = batch.items().size() + batch.skipped();
        return new BrandImportState.Counts(found, created, updated, skipped, hidden,
            report(batch, newSoldOut, refused).total(), created + updated + unchanged,
            report(batch, newSoldOut, refused).skips());
    }

    private record Report(int total, BrandImportState.Skips skips) {}

    /**
     * «У фіді N товарів, імпортовано M» and why the rest were not (ADR-0017, addendum
     * 2026-12-02). For a feed the feed's own counts; a shop or sitemap listing has no reasons
     * for its skipped products beyond sold out, so they count as «other».
     */
    private static Report report(ImportBatch batch, int newSoldOut, int refused) {
        MerchantFeed.Report feed = batch.report();
        if (feed != null) {
            return new Report(feed.total(), new BrandImportState.Skips(feed.notClothing(), newSoldOut,
                feed.notUah(), feed.noPhoto(), feed.other() + feed.overCap() + refused));
        }
        return new Report(batch.items().size() + batch.skipped(),
            new BrandImportState.Skips(0, newSoldOut, 0, 0, batch.skipped() + refused));
    }

    /**
     * The site's logo from its home page (SiteLogo, like the demo import): the page through the
     * run's fetcher, the pictures through one for images on the same domain (robots.txt, pauses,
     * public addresses, ≤ 5 MB). {@link SiteLogo.Logo#NONE} on any trouble.
     */
    private SiteLogo.Logo siteLogo(PoliteFetcher fetcher, String domain, String host, UUID brandId) {
        try {
            PoliteFetcher pictures = fetchers.forSiteImages(domain, host);
            pictures.loadRobots();
            return SiteLogo.fetch(fetcher, fetcher.baseUrl(), SiteLogo.loaderOf(pictures));
        } catch (SourceStoppedException | IOException e) {
            log.info("Brand import of {}: no site logo: {}", brandId, e.getMessage());
            return SiteLogo.Logo.NONE;
        }
    }

    /**
     * A found PNG/JPEG/WEBP goes to {@code images} with its background (the same bytes reuse the
     * stored picture); {@code site_logo_url} gets its URL or an SVG's, as before (null = none).
     * An SVG logo drops the stored picture (it would be shown before the URL), keeping the SVG's
     * background. A run that finds nothing keeps the stored picture.
     */
    private void saveSiteLogo(UUID brandId, SiteLogo.Logo logo) {
        if (logo.imageBytes() != null) {
            UUID imageId = images.saveFetchedLogo(logo.imageBytes(), repository.siteLogoImageId(brandId));
            if (imageId != null) {
                repository.saveSiteLogoImage(brandId, imageId, logo.background());
            }
        } else if (logo.svgUrl() != null) {
            repository.saveSiteLogoImage(brandId, null, logo.background());
        }
        repository.saveSiteLogo(brandId, logo.url());
    }

    private void fail(UUID brandId, String method, BrandImportState.Counts counts, ErrorCode code) {
        repository.finish(brandId, false, method, counts, code.name());
    }
}
