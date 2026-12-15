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
         * Kept for older clients: the first of {@code heroPhotoUrls}, or null (AUTO).
         */
        String heroPhotoUrl,
        /**
         * ADR-0032: how the brand's hero slide looks, {@code AUTO | WIDE | PAIR}. Only a consented
         * registered brand with the photos its mode needs gets WIDE / PAIR; everyone else AUTO.
         */
        String heroMode,
        /**
         * ADR-0032: the brand's own hero photos in its order ({@code https://} or
         * {@code /api/images/<id>}): one for WIDE, two for PAIR, none for AUTO.
         */
        java.util.List<String> heroPhotoUrls) {}
