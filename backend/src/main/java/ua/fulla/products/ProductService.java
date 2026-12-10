package ua.fulla.products;

import java.util.Collection;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.Set;
import java.util.UUID;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import ua.fulla.brandprofile.BrandProfileService;
import ua.fulla.common.ApiException;
import ua.fulla.common.ErrorCode;
import ua.fulla.images.ImageService;

@Service
public class ProductService {

    /** «Немає на сайті» cards leave the cabinet list after this long (ADR-0017); rows stay. */
    static final java.time.Duration KEEP_MISSING_IN_LIST = java.time.Duration.ofDays(30);

    /** Bulk publish result (api.md): the published IDs and the ones that were not (unknown, foreign, not a Draft). */
    record BulkPublishResult(List<UUID> publishedIds, List<UUID> skippedIds) {}

    /** Bulk unpublish result (api.md): the IDs back to Draft and the ones that were not. */
    record BulkUnpublishResult(List<UUID> unpublishedIds, List<UUID> skippedIds) {}

    private final ProductRepository repository;
    private final ImageService images;
    private final BrandProfileService profiles;

    ProductService(ProductRepository repository, ImageService images, BrandProfileService profiles) {
        this.repository = repository;
        this.images = images;
        this.profiles = profiles;
    }

    List<ProductCard> listOwn(UUID brandId) {
        return repository.listOwn(brandId, KEEP_MISSING_IN_LIST);
    }

    /**
     * Creates a Draft card (US-25.1, US-26). The field formats are already checked by Bean
     * Validation on the request record; here come the rules that need the database.
     */
    @Transactional
    ProductCard createDraft(UUID brandId, ProductDraft draft) {
        // T-8: an unknown image and another brand's image get the same answer (Q-04).
        if (draft.photoImageId() != null && !images.isOwnedBy(draft.photoImageId(), brandId)) {
            throw new ApiException(HttpStatus.NOT_FOUND, ErrorCode.NOT_FOUND,
                "photoImageId is unknown or belongs to another brand", Map.of("photoImageId", ErrorCode.NOT_FOUND));
        }
        // ADR-0019: the brand's choice, or (no category in the request) the one the name gives.
        boolean manual = draft.category() != null;
        ProductCategory category = manual ? draft.category() : CategoryClassifier.classifyName(draft.name());
        // «Для кого»: the brand's choice, or what the name gives (a dress is women's, else unisex).
        boolean genderManual = draft.gender() != null;
        ProductGender gender = genderManual ? draft.gender()
            : GenderClassifier.classify(List.of(), null, draft.name(), category);
        // T-2: the insert itself checks that the brand name is saved.
        UUID id = repository.insertDraft(brandId, draft, category, manual, gender, genderManual)
            .orElseThrow(() -> new ApiException(HttpStatus.CONFLICT, ErrorCode.PROFILE_INCOMPLETE,
                "Save the brand name before creating cards"));
        return repository.findOwn(id, brandId)
            .orElseThrow(() -> new IllegalStateException("Card " + id + " vanished right after its insert"));
    }

    /**
     * Edits a Draft (US-26 S1, T-3). Same field rules as create; a Published card →
     * {@code 409 CARD_NOT_EDITABLE}; an unknown or foreign card → 404. Fields of an imported card
     * that change are marked as edited by hand, so the next import keeps them (ADR-0017).
     */
    @Transactional
    ProductCard updateDraft(UUID brandId, UUID id, ProductDraft draft) {
        if (draft.photoImageId() != null && !images.isOwnedBy(draft.photoImageId(), brandId)) {
            throw new ApiException(HttpStatus.NOT_FOUND, ErrorCode.NOT_FOUND,
                "photoImageId is unknown or belongs to another brand", Map.of("photoImageId", ErrorCode.NOT_FOUND));
        }
        if (repository.updateDraft(id, brandId, draft) == 0) {
            findOwnOrNotFound(id, brandId);
            throw new ApiException(HttpStatus.CONFLICT, ErrorCode.CARD_NOT_EDITABLE,
                "a published card can't be edited; unpublish it first");
        }
        return findOwnOrNotFound(id, brandId);
    }

    /**
     * Publishes many Drafts at once (ADR-0017, e.g. imported drafts) with the same gate as one
     * card (T-1): one conditional {@code UPDATE}. Nothing published and no consent →
     * {@code 409 CONSENT_REQUIRED}; IDs that are unknown, foreign, not a Draft or «Немає на сайті»
     * are returned in {@code skippedIds} (no 404, so nothing about other brands is revealed).
     */
    @Transactional
    BulkPublishResult publishMany(UUID brandId, List<UUID> ids) {
        Set<UUID> requested = new LinkedHashSet<>(ids);
        List<UUID> published = repository.publishMany(requested, brandId);
        if (published.isEmpty() && profiles.get(brandId).consentGivenAt() == null) {
            throw new ApiException(HttpStatus.CONFLICT, ErrorCode.CONSENT_REQUIRED,
                "Brand consent is required before publishing");
        }
        Set<UUID> done = Set.copyOf(published);
        List<UUID> publishedInOrder = requested.stream().filter(done::contains).toList();
        List<UUID> skipped = requested.stream().filter(id -> !done.contains(id)).toList();
        return new BulkPublishResult(publishedInOrder, skipped);
    }

    /**
     * Draft → Published (US-31, US-22.2). The rules are checked by the {@code UPDATE} itself (T-1).
     * When it changes nothing, the card is re-read only to choose the answer: unknown or another
     * brand's card → 404 (Q-04); already Published → 409 INVALID_STATE; no longer on the brand's
     * site → 409 PRODUCT_NOT_ON_SITE (ADR-0017); still a Draft → the only remaining condition is
     * the consent → 409 CONSENT_REQUIRED.
     *
     * <p>{@code PUBLISH_FIELDS_MISSING} is never returned: the NOT NULL and CHECK constraints on
     * {@code products} make every Draft complete (US-31 S2 note, G-02).
     */
    @Transactional
    ProductCard publish(UUID brandId, UUID id) {
        if (repository.publish(id, brandId) == 0) {
            ProductCard card = findOwnOrNotFound(id, brandId);
            if (card.status() == ProductStatus.PUBLISHED) {
                throw new ApiException(HttpStatus.CONFLICT, ErrorCode.INVALID_STATE, "card is already published");
            }
            if (card.notOnSite()) {
                throw new ApiException(HttpStatus.CONFLICT, ErrorCode.PRODUCT_NOT_ON_SITE,
                    "the brand's site no longer lists this card");
            }
            throw new ApiException(HttpStatus.CONFLICT, ErrorCode.CONSENT_REQUIRED,
                "Brand consent is required before publishing");
        }
        return findOwnOrNotFound(id, brandId);
    }

    /**
     * Published → Draft for many cards at once (US-31 CL, T-4), «Зняти вибрані з публікації». IDs
     * that are unknown, another brand's or already a Draft are returned in {@code skippedIds}
     * (no 404, so nothing about other brands is revealed).
     */
    @Transactional
    BulkUnpublishResult unpublishMany(UUID brandId, List<UUID> ids) {
        Set<UUID> requested = new LinkedHashSet<>(ids);
        Set<UUID> done = Set.copyOf(repository.unpublishMany(requested, brandId));
        return new BulkUnpublishResult(
            requested.stream().filter(done::contains).toList(),
            requested.stream().filter(id -> !done.contains(id)).toList());
    }

    /** Published → Draft (US-31 CL), T-4. Consent is not needed to hide a card. */
    @Transactional
    ProductCard unpublish(UUID brandId, UUID id) {
        if (repository.unpublish(id, brandId) == 0) {
            findOwnOrNotFound(id, brandId);
            throw new ApiException(HttpStatus.CONFLICT, ErrorCode.INVALID_STATE, "card is already a draft");
        }
        return findOwnOrNotFound(id, brandId);
    }

    /**
     * «Прибрати зі списку» (ADR-0017): only a «Немає на сайті» card; repeating it is fine. Another
     * brand's or unknown card → 404; a card the site lists → 409 INVALID_STATE.
     */
    @Transactional
    void removeFromList(UUID brandId, UUID id) {
        if (repository.removeFromList(id, brandId) == 0 && !findOwnOrNotFound(id, brandId).notOnSite()) {
            throw new ApiException(HttpStatus.CONFLICT, ErrorCode.INVALID_STATE,
                "only a card that is no longer on the brand's site can be removed from the list");
        }
    }

    private ProductCard findOwnOrNotFound(UUID id, UUID brandId) {
        // An unknown card and another brand's card get the same answer (Q-04, INV-07).
        return repository.findOwn(id, brandId)
            .orElseThrow(() -> new ApiException(HttpStatus.NOT_FOUND, ErrorCode.NOT_FOUND,
                "card is unknown or belongs to another brand"));
    }

    /**
     * Dev-only demo import (ADR-0014, T-15): creates or updates the card of one source item.
     * Only rows with a {@code source_id} are touched; T-1 (consent) and T-2 (brand name) don't
     * apply to them (data-model.md §5.4). Returns the card ID.
     */
    /**
     * A one-gender source (import config {@code default-gender}): every card of it gets that
     * gender, except those set by hand. Returns how many cards changed.
     */
    public int setImportedGender(UUID sourceId, ProductGender gender) {
        return repository.setImportedGender(sourceId, gender);
    }

    /** Per brand, its Published cards by gender (logged after every import). */
    public List<GenderCount> genderCountsByBrand() {
        return repository.genderCountsByBrand();
    }

    public UUID upsertImported(ImportedCard card) {
        return repository.upsertImported(card);
    }

    /** Demo import crawl (ADR-0014): page URL → what the last import saw of it, for the source's cards. */
    public java.util.Map<String, ImportedPage> importedPages(UUID sourceId) {
        return repository.importedPages(sourceId);
    }

    /** Dev re-import from scratch (ADR-0014): forget the source's page lastmods, so every page is read again. */
    public int forgetImportedLastmods(UUID sourceId) {
        return repository.forgetImportedLastmods(sourceId);
    }

    /** Demo import crawl: the cards of these pages are unchanged on the site; returns how many. */
    public int touchImported(UUID sourceId, Collection<String> pageUrls) {
        return pageUrls.isEmpty() ? 0 : repository.touchImported(sourceId, pageUrls);
    }

    /** Demo import crawl, end of a complete pass: hides the source's cards not synced since it began. */
    public int unpublishImportedNotSyncedSince(UUID sourceId, java.time.Instant passStartedAt) {
        return repository.unpublishImportedNotSyncedSince(sourceId, passStartedAt);
    }

    /** Demo import: the photo URL of each of the source's Published cards, by {@code external_id}. */
    public java.util.Map<String, String> publishedImportedPhotos(UUID sourceId) {
        return repository.publishedImportedPhotos(sourceId);
    }

    /** Demo import: these cards of the source go to Draft (a photo that no longer opens); never deleted. */
    public int hideImported(UUID sourceId, Collection<String> externalIds) {
        return repository.hideImported(sourceId, externalIds);
    }

    /** Demo import cap (ADR-0014, addendum 2026-12-02): the source's Published cards. */
    public List<PublishedImport> publishedImported(UUID sourceId) {
        return repository.publishedImported(sourceId);
    }

    /** Demo import cap: only the {@code cap} newest Published cards of the source stay; the rest go to Draft. */
    public int hideImportedOverCap(UUID sourceId, int cap) {
        return cap <= 0 ? 0 : repository.hideImportedOverCap(sourceId, cap);
    }

    /** Demo import stock check (ADR-0014 addendum (3)): the next cards whose pages to read. */
    public List<StockCandidate> stockCandidates(UUID sourceId, int limit) {
        return repository.stockCandidates(sourceId, limit);
    }

    /** Demo import stock check: the card's sizes with the quantities its page states. */
    public void saveStock(UUID productId, List<ProductSize> sizes) {
        repository.saveStock(productId, sizes);
    }

    /** Dev import command (ADR-0014): the source's Published cards now. Read-only. */
    public int countPublishedImported(UUID sourceId) {
        return repository.countPublishedImported(sourceId);
    }

    /** Dev size check (ADR-0014): up to {@code count} random Published cards of the source. Read-only. */
    public List<ImportedSample> sampleImported(UUID sourceId, int count) {
        return repository.sampleImported(sourceId, count);
    }

    /**
     * Brand site import (ADR-0017): stores one item of the brand's site. An existing card of the
     * same {@code externalId} is updated (hand-edited fields kept, also on a Published card); a new
     * one becomes a Draft, only when {@code available} (a sold-out item is not added). The import
     * never publishes.
     */
    @Transactional
    public BrandImportedCard.Result storeBrandImported(BrandImportedCard card, boolean available) {
        Optional<Boolean> changed = repository.updateBrandImported(card);
        if (changed.isPresent()) {
            return changed.get() ? BrandImportedCard.Result.UPDATED : BrandImportedCard.Result.UNCHANGED;
        }
        if (!available) {
            return BrandImportedCard.Result.NOT_CREATED;
        }
        return repository.insertBrandImported(card).isPresent()
            ? BrandImportedCard.Result.CREATED
            : BrandImportedCard.Result.NOT_CREATED;
    }

    /**
     * Dev demo seed only (ADR-0022): publishes the brand's imported Drafts with these external IDs
     * through the same conditional {@code UPDATE} as {@link #publishMany} (T-1: consent required).
     * Returns how many were published.
     */
    @Transactional
    public int publishImported(UUID brandId, Collection<String> externalIds) {
        if (externalIds.isEmpty()) {
            return 0;
        }
        List<UUID> ids = repository.findIdsByExternalIds(brandId, ProductRepository.SITE, externalIds);
        return ids.isEmpty() ? 0 : repository.publishMany(ids, brandId).size();
    }

    /**
     * Brand CSV import (ADR-0017, addendum (3)): stores one valid row. The brand's CSV card of the
     * same «Артикул» is updated with the file's values (also a Published one); otherwise a new
     * Draft is added. The import never publishes.
     */
    @Transactional
    public BrandImportedCard.Result storeCsvImported(CsvImportedCard card) {
        Optional<Boolean> changed = repository.updateCsvImported(card);
        if (changed.isPresent()) {
            return changed.get() ? BrandImportedCard.Result.UPDATED : BrandImportedCard.Result.UNCHANGED;
        }
        return repository.insertCsvImported(card).isPresent()
            ? BrandImportedCard.Result.CREATED
            : BrandImportedCard.Result.NOT_CREATED;
    }

    /**
     * After an upload: the brand's CSV cards whose «Артикул» the file does not contain become «Немає
     * у файлі»; Published ones go to Draft in the same statement. Never deletes.
     */
    public CsvImportedCard.NotInFile markNotInCsvFile(UUID brandId, Collection<String> skusInFile) {
        List<Boolean> wasPublished = repository.markMissingCsvImported(brandId, skusInFile);
        int unpublished = (int) wasPublished.stream().filter(Boolean.TRUE::equals).count();
        return new CsvImportedCard.NotInFile(wasPublished.size(), unpublished);
    }

    /** The photo URLs the brand's CSV cards store now: the import does not check them again. */
    public java.util.Set<String> csvPhotoUrls(UUID brandId) {
        return java.util.Set.copyOf(repository.csvPhotoUrls(brandId));
    }

    /** ADR-0017: the brand's Published imported cards of these (sold-out) items go to Draft. */
    public int hideBrandImported(UUID brandId, Collection<String> externalIds) {
        return repository.hideBrandImported(brandId, externalIds);
    }

    /**
     * ADR-0017, like T-16: after a complete listing of the site, the brand's imported cards that
     * the site no longer lists become «Немає на сайті»; Published ones go to Draft (out of the
     * feed) in the same statement. Never deletes. Returns how many were Published.
     */
    public int markMissingBrandImported(UUID brandId, Collection<String> listedExternalIds) {
        return repository.markMissingBrandImported(brandId, listedExternalIds);
    }

    /**
     * T-16: after a complete run, hides (Draft) the source's published cards that the run did not
     * see. Never deletes. Returns how many cards were hidden.
     */
    public int unpublishMissingImported(UUID sourceId, Collection<String> seenExternalIds) {
        return repository.unpublishMissingImported(sourceId, seenExternalIds);
    }

    /** A Published card's name and photo (the virtual try-on, ADR-0030); empty = no such card. */
    public Optional<PublishedPhoto> publishedPhoto(UUID productId) {
        return repository.publishedPhoto(productId);
    }
}
