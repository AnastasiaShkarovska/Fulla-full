package ua.fulla.catalogimport;

import java.time.Instant;
import java.util.ArrayList;
import java.util.Collection;
import java.util.HashMap;
import java.util.HashSet;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;
import ua.fulla.products.ImportedPage;
import ua.fulla.products.PublishedImport;

/**
 * One run of the demo import over a source's whole catalogue (ADR-0014, addendum 2026-12-01).
 * In: where the current pass stopped ({@code cursor}, null = from the start), when the last
 * complete pass ended, what the database knows of the source's pages, and the listing's HTTP
 * validators. Out, filled by the importer: the items read, the pages seen unchanged, the new
 * cursor, whether the pass is now complete and whether every page of it could be read. Nothing
 * is stored until the run ends ({@link CatalogSyncService#applyCrawl}), so a run that fails keeps
 * the old cursor and loses nothing that was stored before.
 */
final class Crawl {

    /** An item read in this run, with the page it came from and that page's lastmod. */
    record Read(ImportedItem item, String pageUrl, String lastmod) {}

    private final String cursor;
    private final Instant lastPassCompletedAt;
    private final Map<String, ImportedPage> known;
    private final String listingEtag;
    private final String listingLastModified;

    private final List<Read> read = new ArrayList<>();
    private final Set<String> unchanged = new LinkedHashSet<>();
    private String nextCursor;
    private boolean passComplete;
    private boolean clean = true;
    private boolean listingUnchanged;
    private String newListingEtag;
    private String newListingLastModified;

    Crawl(String cursor, Instant lastPassCompletedAt, Map<String, ImportedPage> known, String listingEtag,
            String listingLastModified) {
        this.cursor = cursor;
        this.nextCursor = cursor;
        this.lastPassCompletedAt = lastPassCompletedAt;
        this.known = Map.copyOf(known);
        this.listingEtag = listingEtag;
        this.listingLastModified = listingLastModified;
    }

    private Instant passStartedAt = Instant.EPOCH;
    private boolean passClean = true;

    /**
     * The start of this pass and whether its earlier runs read every page; set by
     * {@link CatalogSyncService#beginCrawl}. Returns this.
     */
    Crawl startedAt(Instant passStartedAt, boolean passClean) {
        this.passStartedAt = passStartedAt;
        this.passClean = passClean;
        return this;
    }

    Instant passStartedAt() {
        return passStartedAt;
    }

    /** Every page of the earlier runs of this pass was read. */
    boolean passClean() {
        return passClean;
    }

    // ---------- the cap per source (ADR-0014, addendum 2026-12-02) ----------

    /** {@code max-products-per-source}; 0 = no cap. */
    private int cap;
    /** New Published cards this run may add: the cap minus the source's Published cards now. */
    private int room;
    private final Set<String> publishedIds = new HashSet<>();
    /** Page URL → external ID of the source's Published cards. */
    private final Map<String, String> publishedPages = new HashMap<>();
    /** Published cards not synced in this pass yet (external IDs). */
    private final Set<String> unseen = new HashSet<>();
    /** New available items accepted in this run (external IDs). */
    private final Set<String> added = new HashSet<>();
    private boolean capped;

    /**
     * The cap of this source, set by {@link CatalogSyncService#beginCrawl} after
     * {@link #startedAt}: {@code published} are the source's Published cards (already at most
     * {@code cap}). From then on {@link #store} refreshes every Published card but takes a new item
     * only while there is room, and the pass is done as soon as the source is full and every
     * Published card was seen in this pass ({@link #capReached}). {@code cap} 0 = no cap. Returns this.
     */
    Crawl withCap(int cap, Collection<PublishedImport> published) {
        this.cap = Math.max(0, cap);
        if (this.cap == 0) {
            return this;
        }
        room = Math.max(0, this.cap - published.size());
        for (PublishedImport card : published) {
            publishedIds.add(card.externalId());
            if (card.pageUrl() != null) {
                publishedPages.put(card.pageUrl(), card.externalId());
            }
            if (card.syncedAt() == null || card.syncedAt().isBefore(passStartedAt)) {
                unseen.add(card.externalId());
            }
        }
        return this;
    }

    /**
     * The source has its {@code cap} Published cards and every one of them was seen in this pass:
     * nothing more to read. The fetcher sends no more requests ({@link PoliteFetcher#stopWhen}) and
     * {@link #stopAt} ends the pass instead of keeping a cursor. Always false without a cap.
     */
    boolean capReached() {
        return cap > 0 && added.size() >= room && unseen.isEmpty();
    }

    /**
     * Whether reading this page may give a card: always without a cap or for a Published card's
     * page, else only while there is room. A sitemap walk skips the others without a request.
     */
    boolean hasRoomFor(String pageUrl) {
        return cap == 0 || publishedPages.containsKey(pageUrl) || added.size() < room;
    }

    /** The pass ended because the cap was reached, not at the end of the catalogue. */
    boolean capped() {
        return capped;
    }

    /** A first run: no cursor, no pass done, nothing known. */
    static Crawl fresh() {
        return new Crawl(null, null, Map.of(), null, null);
    }

    // ---------- in ----------

    String cursor() {
        return cursor;
    }

    /** Null until a first pass over the whole catalogue is done. */
    Instant lastPassCompletedAt() {
        return lastPassCompletedAt;
    }

    /** What the last import saw of this page, or null for a page without a card. */
    ImportedPage known(String pageUrl) {
        return known.get(pageUrl);
    }

    String listingEtag() {
        return listingEtag;
    }

    String listingLastModified() {
        return listingLastModified;
    }

    // ---------- out ----------

    /**
     * An item read. With a cap, an item that is not a Published card of the source is dropped once
     * there is no room (only available items take room: an unavailable one becomes a Draft).
     */
    void store(ImportedItem item, String pageUrl, String lastmod) {
        String id = item.externalId();
        String cardOfPage = pageUrl == null ? null : publishedPages.get(pageUrl);
        boolean published = publishedIds.contains(id) || cardOfPage != null;
        if (cap > 0 && !published && !added.contains(id)) {
            if (added.size() >= room) {
                return;
            }
            if (item.available()) {
                added.add(id);
            }
        }
        unseen.remove(id);
        if (cardOfPage != null) {
            unseen.remove(cardOfPage);
        }
        read.add(new Read(item, pageUrl, lastmod));
    }

    /** The card of this page is still on the site and unchanged (lastmod the same, or a 304). */
    void unchanged(String pageUrl) {
        unchanged.add(pageUrl);
        String id = publishedPages.get(pageUrl);
        if (id != null) {
            unseen.remove(id);
        }
    }

    /**
     * Where the next run goes on; the pass is not complete — unless the cap is reached: then the
     * pass is done (no cursor), and the next runs only refresh the source's cards.
     */
    void stopAt(String position) {
        if (capReached()) {
            capped = true;
            completePass();
            return;
        }
        nextCursor = position;
        passComplete = false;
    }

    /** The whole catalogue has been walked; the next run starts a new pass. */
    void completePass() {
        nextCursor = null;
        passComplete = true;
    }

    /** A page or a part of the listing could not be read: this pass must hide nothing. */
    void markIncomplete() {
        clean = false;
    }

    /** The listing answered 304: nothing changed since the last run, nothing to store or hide. */
    void listingNotModified() {
        listingUnchanged = true;
    }

    void listingValidators(String etag, String lastModified) {
        newListingEtag = etag;
        newListingLastModified = lastModified;
    }

    List<Read> read() {
        return List.copyOf(read);
    }

    Set<String> unchangedPages() {
        return Set.copyOf(unchanged);
    }

    String nextCursor() {
        return nextCursor;
    }

    boolean passComplete() {
        return passComplete;
    }

    boolean clean() {
        return clean;
    }

    boolean listingUnchanged() {
        return listingUnchanged;
    }

    String newListingEtag() {
        return newListingEtag;
    }

    String newListingLastModified() {
        return newListingLastModified;
    }
}
