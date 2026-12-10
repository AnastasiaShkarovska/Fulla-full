package ua.fulla.catalogimport;

import java.time.Duration;
import java.time.Instant;
import java.util.HashMap;
import java.util.LinkedHashSet;
import java.util.Map;
import java.util.Set;
import java.util.UUID;
import java.util.function.Predicate;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.stereotype.Service;
import ua.fulla.images.ImageService;
import ua.fulla.products.ImportedCard;
import ua.fulla.products.ProductGender;
import ua.fulla.products.ProductService;

/**
 * Stores what an importer read (ADR-0014, T-15…T-18). No network here: the fetching part lives
 * in {@link CatalogImportJob}, which exists only in profile dev. Cards are written only through
 * {@link ProductService}, the one package that changes card status.
 */
@Service
class CatalogSyncService {

    private static final Logger log = LoggerFactory.getLogger(CatalogSyncService.class);

    private final CatalogSourceRepository sources;
    private final ProductService products;
    /** default-gender per source code (CatalogImportJob sets it before every run). */
    private final Map<String, ProductGender> defaultGenders = new java.util.concurrent.ConcurrentHashMap<>();
    private final ImageService images;

    CatalogSyncService(CatalogSourceRepository sources, ProductService products, ImageService images) {
        this.sources = sources;
        this.products = products;
        this.images = images;
    }

    /** Demo import: the photo URL of each of the source's Published cards (already shown, so checked). */
    Map<String, String> publishedPhotos(UUID sourceId) {
        return products.publishedImportedPhotos(sourceId);
    }

    /** A source whose brands are brands of their own (not a marketplace). */
    UUID registerSource(String code, String baseUrl) {
        return registerSource(code, baseUrl, null);
    }

    /** {@code marketplaceName}: see {@link CatalogImporter#marketplaceName()} (ADR-0020). */
    UUID registerSource(String code, String baseUrl, String marketplaceName) {
        return sources.registerSource(code, baseUrl, marketplaceName);
    }

    /** T-18: false when the source already ran within {@code minInterval}. */
    boolean claimRun(String code, Duration minInterval) {
        return sources.claimRun(code, minInterval);
    }

    void finishRun(String code, RunStatus status) {
        sources.finishRun(code, status);
    }

    /** Stock check (ADR-0014 addendum (3)): the next Published cards whose pages to read. */
    java.util.List<ua.fulla.products.StockCandidate> stockCandidates(UUID sourceId, int limit) {
        return products.stockCandidates(sourceId, limit);
    }

    /** Stock check: the card's sizes with the quantities its page states, and the check time. */
    void saveStock(UUID productId, java.util.List<ua.fulla.products.ProductSize> sizes) {
        products.saveStock(productId, sizes);
    }

    /** The source site's logo URL ({@code https://} only, ADR-0015). */
    void saveLogo(String code, String logoUrl) {
        sources.saveLogo(code, logoUrl);
    }

    /**
     * What {@link SiteLogo} found on the source's home page: a PNG/JPEG/WEBP goes to
     * {@code images} (the same bytes as the stored one reuse it) with the background it reads
     * on; the URL (the picture's, or an SVG's) goes to {@code logo_url}. An SVG logo drops the
     * stored picture (it would be shown before the URL), keeping the SVG's background. Nothing
     * found: the last logo stays.
     */
    void saveLogo(String code, SiteLogo.Logo logo) {
        if (logo.imageBytes() != null) {
            UUID imageId = images.saveFetchedLogo(logo.imageBytes(), sources.logoImageId(code));
            if (imageId != null) {
                sources.saveLogoImage(code, imageId, logo.background());
            }
        } else if (logo.svgUrl() != null) {
            sources.saveLogoImage(code, null, logo.background());
        }
        if (logo.url() != null) {
            sources.saveLogo(code, logo.url());
        }
    }

    /**
     * A logo set in the config ({@code logo-url}): kept as a URL only (never downloaded), and an
     * earlier downloaded picture is dropped so the URL is the one shown; the tile background is
     * then the config's {@code logo-background}.
     */
    void saveConfiguredLogo(String code, String logoUrl) {
        sources.saveLogoImage(code, null, null);
        sources.saveLogo(code, logoUrl);
    }

    /**
     * The tile background the source's logo needs, from {@code logo-background} of its config:
     * {@code light}, {@code dark} or {@code #rrggbb} (checked by {@link ImportProperties.Source}).
     */
    void saveLogoBackground(String code, String background) {
        sources.saveLogoBackground(code, background);
    }

    /** Where the source's walk stands; empty before its first registration. */
    java.util.Optional<CrawlState> crawlState(String code) {
        return sources.crawlState(code);
    }

    /**
     * The context of one run (ADR-0014, addendum 2026-12-01): a new pass starts when none is going
     * on; the cards' pages as the database knows them come along. Returns the crawl and the start of
     * its pass.
     */
    Crawl beginCrawl(String code, CrawlState state) {
        return beginCrawl(code, state, 0);
    }

    /**
     * {@link #beginCrawl(String, CrawlState)} with the cap per source (ADR-0014, addendum
     * 2026-12-02; {@code cap} 0 = none). First, a source with more Published cards than the cap
     * keeps only the {@code cap} newest (the latest {@code published_at}); the others go to Draft
     * like cards no longer on the site, nothing deleted. Then the crawl learns the source's
     * Published cards: it refreshes them all, takes new items only while there is room, and its
     * pass is done once the source is full and each of them was seen.
     */
    Crawl beginCrawl(String code, CrawlState state, int cap) {
        Crawl crawl = startCrawl(code, state);
        if (cap > 0) {
            int hidden = products.hideImportedOverCap(state.sourceId(), cap);
            if (hidden > 0) {
                log.info("Source {}: {} cards over the cap of {} hidden (the newest {} stay)", code, hidden, cap, cap);
            }
            crawl.withCap(cap, products.publishedImported(state.sourceId()));
        }
        return crawl;
    }

    private Crawl startCrawl(String code, CrawlState state) {
        Instant passStartedAt = state.passStartedAt();
        String cursor = state.cursor();
        if (passStartedAt == null) {
            passStartedAt = sources.startPass(code);
            cursor = null;
        }
        return new Crawl(cursor, state.passCompletedAt(), products.importedPages(state.sourceId()),
            state.listingEtag(), state.listingLastModified()).startedAt(passStartedAt, state.passStartedAt() == null || state.passClean());
    }

    /**
     * Stores what one run read: the items (new cards, or new price, sizes and availability), the
     * pages seen unchanged (their cards stay), the listing's validators, and where the pass
     * stands. At the end of a complete pass whose every page was read, the source's Published
     * cards not synced since the pass began are no longer on the site and go to Draft.
     */
    /**
     * The source's {@code default-gender} (null = none, GenderClassifier decides): kept for the
     * items of its next runs, and set on its stored cards now — except those the brand set by
     * hand. Returns how many cards changed.
     */
    int useDefaultGender(String code, ProductGender gender) {
        if (gender == null) {
            defaultGenders.remove(code);
            return 0;
        }
        defaultGenders.put(code, gender);
        int changed = products.setImportedGender(sources.findId(code).orElseThrow(), gender);
        if (changed > 0) {
            log.info("Source {}: {} cards set to its default gender {}", code, changed, gender);
        }
        return changed;
    }

    /** Who an item of this source is for: its default-gender, else what its texts say. */
    private ProductGender genderOf(String code, ImportedItem item) {
        ProductGender gender = defaultGenders.get(code);
        return gender == null ? item.gender() : gender;
    }

    /** One log line per brand: how many of its Published cards are WOMEN, MEN and UNISEX. */
    void logGenderCounts() {
        products.genderCountsByBrand().forEach(count -> log.info("Gender of Published cards — {}", count));
    }

    RunStatus applyCrawl(String code, Crawl crawl) {
        return applyCrawl(code, crawl, item -> true);
    }

    /**
     * Like {@link #applyCrawl(String, Crawl)}, but an item whose photo does not open as an image
     * ({@code photoOk} false) is not stored: it is logged, and its card, if Published, goes to
     * Draft — a card without a photo is never shown to buyers. {@code photoOk} may use the network
     * (the import job's photo check); this class itself never does.
     */
    RunStatus applyCrawl(String code, Crawl crawl, Predicate<ImportedItem> photoOk) {
        UUID sourceId = sources.findId(code).orElseThrow();
        Map<String, UUID> brandIds = new HashMap<>();
        Set<String> seen = new LinkedHashSet<>();
        Set<String> noPhoto = new LinkedHashSet<>();
        int stored = 0;
        for (Crawl.Read read : crawl.read()) {
            ImportedItem item = read.item();
            if (!seen.add(item.externalId())) {
                continue;
            }
            // Colour switching: a product with colour variants is stored as one card per colour.
            for (ColorSplit.Part part : ColorSplit.parts(item)) {
                ImportedItem card = part.item();
                if (!photoOk.test(card)) {
                    log.info("Source {}: item {} skipped, its photo does not open as an image: {} ({})", code,
                        card.externalId(), card.photoUrl(), card.productUrl());
                    noPhoto.add(card.externalId());
                    continue;
                }
                try {
                    UUID brandId = brandIds.computeIfAbsent(card.brandName(), name -> sources.sourceBrandId(sourceId, name));
                    products.upsertImported(new ImportedCard(sourceId, brandId, card.externalId(), card.name(),
                        card.priceUah(), card.photoUrl(), card.productUrl(), card.available(), card.sizes(), card.colors(),
                        card.material(), card.description(), card.category(), read.pageUrl(), read.lastmod(),
                        genderOf(code, card), part.modelKey()));
                    stored++;
                } catch (DataIntegrityViolationException e) {
                    log.warn("Imported item {} rejected by the database: {}", card.externalId(),
                        e.getMostSpecificCause().getMessage());
                    crawl.markIncomplete();
                }
            }
        }
        int withoutPhoto = products.hideImported(sourceId, noPhoto);
        if (!noPhoto.isEmpty()) {
            log.info("Source {}: {} items without a photo skipped, {} of their cards hidden", code, noPhoto.size(),
                withoutPhoto);
        }
        int unchanged = products.touchImported(sourceId, crawl.unchangedPages());
        if (crawl.newListingEtag() != null || crawl.newListingLastModified() != null) {
            sources.saveListingValidators(code, crawl.newListingEtag(), crawl.newListingLastModified());
        }
        int hidden = 0;
        if (crawl.passComplete()) {
            if (crawl.passClean() && crawl.clean() && !crawl.listingUnchanged()) {
                hidden = products.unpublishImportedNotSyncedSince(sourceId, crawl.passStartedAt());
            }
            sources.completePass(code);
        } else {
            sources.saveCursor(code, crawl.nextCursor(), crawl.clean());
        }
        log.info("Source {}: {} items stored, {} unchanged, {} gone cards hidden, pass {}{}", code, stored, unchanged,
            hidden, crawl.capped() ? "done (the cap is reached)"
                : crawl.passComplete() ? "complete" : "goes on at " + crawl.nextCursor(),
            crawl.clean() ? "" : " (some pages not read)");
        return crawl.clean() ? RunStatus.OK : RunStatus.PARTIAL;
    }

    /**
     * Upserts every item (new card, or new price, sizes and availability for a known
     * {@code external_id}; the same ID twice in one batch is stored once). After a complete
     * batch, the source's published cards that the batch didn't contain are hidden (T-16);
     * after an incomplete one nothing is hidden, so a network error doesn't empty the feed.
     */
    RunStatus apply(UUID sourceId, ImportBatch batch) {
        Set<String> seen = new LinkedHashSet<>();
        Map<String, UUID> brandIds = new HashMap<>();
        int stored = 0;
        Set<String> sourceProducts = new LinkedHashSet<>();
        for (ImportedItem whole : batch.items()) {
            if (!sourceProducts.add(whole.externalId())) {
                continue;
            }
            // Colour switching: a product with colour variants is stored as one card per colour.
            for (ColorSplit.Part part : ColorSplit.parts(whole)) {
                ImportedItem item = part.item();
                if (!seen.add(item.externalId())) {
                    continue;
                }
                try {
                    UUID brandId = brandIds.computeIfAbsent(item.brandName(), name -> sources.sourceBrandId(sourceId, name));
                    products.upsertImported(new ImportedCard(
                        sourceId,
                        brandId,
                        item.externalId(),
                        item.name(),
                        item.priceUah(),
                        item.photoUrl(),
                        item.productUrl(),
                        item.available(),
                        item.sizes(),
                        item.colors(),
                        item.material(),
                        item.description(),
                        item.category(),
                        null,
                        null,
                        item.gender(),
                        part.modelKey()));
                    stored++;
                } catch (DataIntegrityViolationException e) {
                    // Still counted as seen, so an existing card of this item is not hidden by mistake.
                    log.warn("Imported item {} rejected by the database: {}", item.externalId(),
                        e.getMostSpecificCause().getMessage());
                }
            }
        }
        int hidden = batch.complete() ? products.unpublishMissingImported(sourceId, seen) : 0;
        log.info("Source {}: {} items stored, {} missing cards hidden, complete={}", sourceId, stored, hidden,
            batch.complete());
        return batch.complete() ? RunStatus.OK : RunStatus.PARTIAL;
    }
}
