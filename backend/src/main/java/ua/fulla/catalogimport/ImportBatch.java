package ua.fulla.catalogimport;

import java.util.List;
import java.util.Set;

/**
 * What one run read from a source. {@code complete} is false when some pages failed or the
 * source stopped us midway: then items missing from the batch are NOT hidden (T-16).
 *
 * <p>The brand site import (ADR-0017) also fills: {@code listedIds}, the external IDs of every
 * product the site lists (also beyond the item cap; only meaningful when {@code complete});
 * {@code method} ({@code feed}, {@code shopify}, {@code sitemap}, or null when nothing worked);
 * {@code sourceUrl}, where the items were read (null = each item's own product page); and
 * {@code skipped}, products read but not imported (not clothing, another currency, invalid).
 */
record ImportBatch(List<ImportedItem> items, boolean complete, Set<String> listedIds, String method,
        String sourceUrl, int skipped,
        /** The brand feed's own counts (ADR-0017, addendum 2026-12-02); null for every other listing. */
        MerchantFeed.Report report,
        /** The feed's ETag / Last-Modified for the next conditional request (addendum (4)). */
        FeedValidators validators,
        /** The feed answered 304: nothing was read, nothing is to be stored (addendum (4)). */
        boolean notModified) {

    ImportBatch {
        items = List.copyOf(items);
        listedIds = Set.copyOf(listedIds);
        validators = validators == null ? FeedValidators.NONE : validators;
    }

    ImportBatch(List<ImportedItem> items, boolean complete, Set<String> listedIds, String method, String sourceUrl,
            int skipped, MerchantFeed.Report report) {
        this(items, complete, listedIds, method, sourceUrl, skipped, report, FeedValidators.NONE, false);
    }

    /** The brand's feed did not change since {@code validators} were stored (304 Not Modified). */
    static ImportBatch feedNotModified(String feedUrl, FeedValidators validators) {
        return new ImportBatch(List.of(), false, Set.of(), null, feedUrl, 0, null, validators, true);
    }

    ImportBatch(List<ImportedItem> items, boolean complete) {
        this(items, complete, Set.of(), null, null, 0, null);
    }

    ImportBatch(List<ImportedItem> items, boolean complete, Set<String> listedIds, String method, String sourceUrl,
            int skipped) {
        this(items, complete, listedIds, method, sourceUrl, skipped, null);
    }
}
