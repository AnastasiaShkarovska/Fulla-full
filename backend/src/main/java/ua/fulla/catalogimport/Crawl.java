package ua.fulla.catalogimport;

import java.time.Instant;
import java.util.ArrayList;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;
import ua.fulla.products.ImportedPage;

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

    void store(ImportedItem item, String pageUrl, String lastmod) {
        read.add(new Read(item, pageUrl, lastmod));
    }

    /** The card of this page is still on the site and unchanged (lastmod the same, or a 304). */
    void unchanged(String pageUrl) {
        unchanged.add(pageUrl);
    }

    /** Where the next run goes on; the pass is not complete. */
    void stopAt(String position) {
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
