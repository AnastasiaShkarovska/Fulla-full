package ua.fulla.catalogimport;

import java.time.Instant;
import java.util.UUID;

/** A row of {@code brand_imports} (ADR-0017); {@code status} and {@code method} lowercase as stored. */
record BrandImportState(
        UUID brandId,
        String status,
        String method,
        Instant startedAt,
        Instant finishedAt,
        Instant lastSuccessAt,
        Counts counts,
        String errorCode,
        Feed feed) {

    static BrandImportState idle(UUID brandId) {
        return new BrandImportState(brandId, "idle", null, null, null, null, Counts.NONE, null, Feed.NONE);
    }

    /**
     * The conditional request of the brand's feed (ADR-0017, addendum 2026-12-02 (4)): the
     * validators of the feed as last imported in full ({@code url}), when it was downloaded, and
     * whether the last run got {@code 304 Not Modified}.
     */
    record Feed(String url, String etag, String lastModified, Instant fetchedAt, boolean notModified) {
        static final Feed NONE = new Feed(null, null, null, null, false);

        /** The validators to send for {@code feedUrl}; none when they belong to another URL. */
        FeedValidators validatorsFor(String feedUrl) {
            if (url == null || !url.equals(feedUrl) || (etag == null && lastModified == null)) {
                return FeedValidators.NONE;
            }
            return new FeedValidators(etag, lastModified);
        }
    }

    int found() {
        return counts.found();
    }

    int created() {
        return counts.created();
    }

    int updated() {
        return counts.updated();
    }

    int skipped() {
        return counts.skipped();
    }

    int hidden() {
        return counts.hidden();
    }

    /**
     * Why products of the listing were not imported (ADR-0017, addendum 2026-12-02): not clothing,
     * new but sold out, a price not in UAH, no {@code https} photo, anything else (no name or link,
     * an ID too long, the brand name missing, a database refusal).
     */
    record Skips(int notClothing, int soldOut, int notUah, int noPhoto, int other) {
        static final Skips NONE = new Skips(0, 0, 0, 0, 0);

        int sum() {
            return notClothing + soldOut + notUah + noPhoto + other;
        }
    }

    /**
     * The counts of one finished run. {@code total}: products the listing (the feed) names;
     * {@code imported}: those of them in FULLA now (new, changed or unchanged cards).
     */
    record Counts(int found, int created, int updated, int skipped, int hidden, int total, int imported,
            Skips skips) {
        static final Counts NONE = new Counts(0, 0, 0, 0, 0, 0, 0, Skips.NONE);

        /** A run without the report (a failure before anything was read). */
        Counts(int found, int created, int updated, int skipped, int hidden) {
            this(found, created, updated, skipped, hidden, 0, 0, Skips.NONE);
        }
    }
}
