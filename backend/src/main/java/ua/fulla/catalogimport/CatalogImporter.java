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
     * Reads at most {@code maxProducts} products. robots.txt is already loaded into the fetcher.
     * Throws when the source can't be read at all (the run is then {@code failed}).
     */
    ImportBatch fetch(PoliteFetcher fetcher, int maxProducts) throws IOException;
}
