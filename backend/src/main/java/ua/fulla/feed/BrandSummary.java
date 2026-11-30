package ua.fulla.feed;

/**
 * One brand of {@code GET /api/brands} (api.md §2.2, ADR-0015). {@code key} = the catalogue's
 * brand key; {@code logoUrl} is {@code /api/images/{id}}, an {@code https://} URL or null.
 */
record BrandSummary(String key, String name, String logoUrl, int productCount,
        /** Store cities (data-model.md §2.7) in directory order; [] = online only. */
        java.util.List<String> storeCities,
        /**
         * The tile background behind {@code logoUrl}: {@code "dark"} for a white source logo
         * ({@code logo-background} of the demo import config), else {@code "light"} (registered
         * brands always).
         */
        String logoBackground) {}
