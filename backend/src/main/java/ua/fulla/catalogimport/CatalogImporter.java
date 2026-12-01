package ua.fulla.catalogimport;

import java.io.IOException;
import java.net.URI;

/**
 * One source adapter of the demo import (ADR-0014; the only interface besides {@code ImageStore}).
 * Implementations only read and parse; storing goes through {@link CatalogSyncService}.
 */
interface CatalogImporter {

    /** {@code catalog_sources.code} from {@code fulla.import.sources}, e.g. {@code vsisvoi} or {@code gunia}. */
    String code();

    /** The source's {@code https://} origin; every fetched URL must have its host. */
    URI baseUrl();

    /**
     * ADR-0020: the marketplace's name when the source is a marketplace of brands (its brands
     * are then collections of this one brand), {@code null} when every brand of the source is a
     * brand of its own. Stored in {@code catalog_sources.marketplace_name}.
     */
    default String marketplaceName() {
        return null;
    }

    /**
     * One run over the source's catalogue (ADR-0014, addendum 2026-12-01): goes on where
     * {@code crawl.cursor()} says, reads within the fetcher's budget (requests and time) and
     * reports what it read and where it stopped into {@code crawl}. robots.txt is already loaded
     * into the fetcher. Throws when the source can't be read at all (the run is then
     * {@code failed} and the cursor stays).
     */
    void crawl(PoliteFetcher fetcher, Crawl crawl) throws IOException;
}
