package ua.fulla.feed;

/**
 * One brand of {@code GET /api/brands} (api.md §2.2, ADR-0015). {@code key} = the catalogue's
 * brand key; {@code logoUrl} is {@code /api/images/{id}}, an {@code https://} URL or null.
 */
record BrandSummary(String key, String name, String logoUrl, int productCount,
        /** Store cities (data-model.md §2.7) in directory order; [] = online only. */
        java.util.List<String> storeCities,
        /**
         * The background of the tile's logo area: {@code "dark"} for a white source logo or the
         * logo's own colour {@code "#rrggbb"} ({@code logo-background} of the demo import config),
         * else {@code "light"} (white; registered brands always).
         */
        String logoBackground,
        /** Clicks of the last 30 days (tile + «Перейти на сайт бренду»), for the tile order. */
        int clicks30d,
        /** When the brand appeared in FULLA (registration / first import), ISO-8601 UTC. */
        java.time.Instant firstSeenAt,
        /**
         * The photo of the brand's slide in the hero carousel: a registered brand's own
         * ({@code brand_profiles.hero_photo_url}, {@code https://}), only with consent; else null.
         */
        String heroPhotoUrl) {}
