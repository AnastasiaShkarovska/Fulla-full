package ua.fulla.catalogimport;

import java.time.Instant;
import java.util.UUID;

/**
 * {@code catalog_sources}' crawl columns (ADR-0014, addendum 2026-12-01): where the current pass
 * over the source's catalogue stopped, when it started ({@code null} = no pass going on), when
 * the last complete pass ended, whether every page of this pass was read, and the listing's HTTP
 * validators.
 */
record CrawlState(UUID sourceId, String cursor, Instant passStartedAt, Instant passCompletedAt, boolean passClean,
        String listingEtag, String listingLastModified) {

    boolean passInProgress() {
        return passStartedAt != null;
    }
}
