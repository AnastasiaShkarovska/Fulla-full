package ua.fulla.catalogimport;

import java.net.URI;
import java.net.URISyntaxException;
import java.time.Duration;
import java.util.HashSet;
import java.util.List;
import java.util.Locale;
import java.util.Set;
import java.util.regex.Pattern;
import org.springframework.boot.context.properties.ConfigurationProperties;

/**
 * {@code fulla.import.*} from application-dev.yml (ADR-0014). The hard limits of the ADR are
 * applied on top of whatever is configured: ≥ 2 s between requests, ≤ 50 products and
 * ≤ 100 requests per source per run, ≥ 10 min between two runs of one source (6 h by default).
 * A single-brand source may fill all its 50 places; on the Всі. Свої feed one collection
 * ({@code g:brand}) takes at most {@code max-products-per-collection} of them (15 by default).
 * The feed itself keeps brands mixed (features/feed/brandAffinity.ts: ≤ 2 in a row), so the
 * old cap of 5 products per brand and run is gone (ADR-0014, addendum 2026-12-01).
 * The sources are a list in the config only, never entered through the API or UI; an invalid
 * source stops the start (the constructor throws while Spring binds the settings).
 */
@ConfigurationProperties("fulla.import")
record ImportProperties(
        boolean enabled,
        Duration delayBetweenRequests,
        Integer maxProductsPerSource,
        Integer maxRequestsPerSource,
        Integer maxProductsPerCollection,
        Duration minRunInterval,
        List<Source> sources) {

    static final Duration MIN_DELAY = Duration.ofSeconds(2);
    static final int MAX_PRODUCTS = 50;
    static final int MAX_REQUESTS = 100;
    /** T-18: a source runs at most once per this interval unless configured otherwise. */
    static final Duration DEFAULT_RUN_INTERVAL = Duration.ofHours(6);
    /** Lower bound of {@code min-run-interval}: a source is never fetched more often. */
    static final Duration MIN_RUN_INTERVAL = Duration.ofMinutes(10);
    /**
     * Всі. Свої lists hundreds of items of one collection ({@code g:brand}) in a row: without a
     * cap per collection the first one or two would take all 50 places of the source.
     */
    static final int DEFAULT_PRODUCTS_PER_COLLECTION = 15;

    /** {@code catalog_sources.code}: the same rule as the DB {@code CHECK} and column length. */
    static final Pattern CODE = Pattern.compile("^[a-z0-9-]+$");
    static final int CODE_MAX = 30;
    /** {@code sitemap-path}: a plain path on the source's own origin (no query, no host). */
    static final Pattern SITEMAP_PATH = Pattern.compile("^/[A-Za-z0-9._/-]+$");
    static final int SITEMAP_PATH_MAX = 100;

    ImportProperties {
        sources = sources == null ? List.of() : List.copyOf(sources);
        Set<String> codes = new HashSet<>();
        for (Source source : sources) {
            if (!codes.add(source.code())) {
                throw new IllegalArgumentException("fulla.import.sources: code '" + source.code() + "' is used twice");
            }
        }
    }

    /** How a source is read. */
    enum SourceType {
        /** One brand's own site: {@link GenericSiteImporter} (Shopify, then sitemap + JSON-LD). The default. */
        GENERIC,
        /** The Всі. Свої marketplace feed ({@link VsiSvoiFeedImporter}). */
        VSISVOI_FEED,
        /** One By One markup ({@link JsonLdSitemapImporter.Site#ONE_BY_ONE}). */
        ONE_BY_ONE,
        /** Cher'17 markup ({@link JsonLdSitemapImporter.Site#CHER17}). */
        CHER17,
        /**
         * Andre Tan markup ({@link JsonLdSitemapImporter.Site#ANDRE_TAN}): the page's JSON-LD lists
         * only similar products, so the product is read from the main block of the page.
         */
        ANDRE_TAN
    }

    /**
     * {@code logo-background}: the background of the logo area of the source's brand tile
     * (ADR-0015, addendum 2026-11-30). The logo is only a URL, so the browser can't measure it:
     * {@code light} (the default, white), {@code dark} (for a white logo) or the logo's own
     * background colour {@code #rrggbb}. The same rule as the DB {@code CHECK}.
     */
    static final Pattern LOGO_BACKGROUND = Pattern.compile("^(light|dark|#[0-9a-f]{6})$");
    static final String LOGO_BACKGROUND_DEFAULT = "light";

    /**
     * One entry of {@code fulla.import.sources}. A new single-brand site needs only
     * {@code code}, {@code url} and {@code brand-name}; {@code type} defaults to {@code generic}.
     *
     * @param code      {@code catalog_sources.code}: {@code ^[a-z0-9-]+$}, at most 30 characters
     * @param url       the site's {@code https://} origin (no user info, path or query)
     * @param brandName the card brand; required except for the marketplace feed, 2–50 characters
     * @param sitemapPath optional, {@code generic} only: the path of the product sitemap on the
     *                    source's own origin when it is not {@code /sitemap.xml} (e.g. the one named
     *                    in robots.txt); {@code /}, then letters, digits, {@code . _ - /}, ≤ 100 characters
     * @param logoBackground optional: {@code light} (the default), {@code dark} for a white logo, or
     *                    the logo's background colour {@code #RRGGBB} (stored in lower case)
     */
    record Source(String code, String url, String brandName, SourceType type, String sitemapPath,
            String logoBackground) {

        Source {
            logoBackground = logoBackground == null || logoBackground.isBlank()
                ? LOGO_BACKGROUND_DEFAULT : logoBackground.strip().toLowerCase(Locale.ROOT);
            if (!LOGO_BACKGROUND.matcher(logoBackground).matches()) {
                throw new IllegalArgumentException("fulla.import.sources: logo-background of '" + code
                    + "' must be light, dark or a colour #RRGGBB, got '" + logoBackground + "'");
            }
            if (code == null || code.length() > CODE_MAX || !CODE.matcher(code).matches()) {
                throw new IllegalArgumentException(
                    "fulla.import.sources: code '" + code + "' must match ^[a-z0-9-]+$ (at most 30 characters)");
            }
            type = type == null ? SourceType.GENERIC : type;
            url = origin(code, url);
            brandName = brandName == null || brandName.isBlank() ? null : brandName.strip();
            if (brandName == null && type != SourceType.VSISVOI_FEED) {
                throw new IllegalArgumentException("fulla.import.sources: source '" + code + "' needs a brand-name");
            }
            if (brandName != null && (brandName.length() < 2 || brandName.length() > 50)) {
                throw new IllegalArgumentException(
                    "fulla.import.sources: brand-name of '" + code + "' must have 2–50 characters");
            }
            sitemapPath = sitemapPath == null || sitemapPath.isBlank() ? null : sitemapPath.strip();
            if (sitemapPath != null && type != SourceType.GENERIC) {
                throw new IllegalArgumentException(
                    "fulla.import.sources: sitemap-path of '" + code + "' is only for type generic");
            }
            if (sitemapPath != null && (sitemapPath.length() > SITEMAP_PATH_MAX
                    || !SITEMAP_PATH.matcher(sitemapPath).matches() || sitemapPath.contains("//")
                    || sitemapPath.contains(".."))) {
                throw new IllegalArgumentException("fulla.import.sources: sitemap-path of '" + code
                    + "' must be a path such as /xml/sitemap_uk.xml, got '" + sitemapPath + "'");
            }
        }

        URI uri() {
            return URI.create(url);
        }

        private static String origin(String code, String url) {
            URI uri;
            try {
                uri = url == null ? null : new URI(url.strip());
            } catch (URISyntaxException e) {
                uri = null;
            }
            boolean onlyOrigin = uri != null && uri.getUserInfo() == null && uri.getQuery() == null
                && uri.getFragment() == null && (uri.getPath() == null || uri.getPath().isEmpty() || uri.getPath().equals("/"));
            if (uri == null || !"https".equalsIgnoreCase(uri.getScheme()) || uri.getHost() == null || !onlyOrigin) {
                throw new IllegalArgumentException(
                    "fulla.import.sources: url of '" + code + "' must be an https:// origin, got '" + url + "'");
            }
            return "https://" + uri.getHost().toLowerCase(Locale.ROOT)
                + (uri.getPort() == -1 ? "" : ":" + uri.getPort());
        }
    }

    Duration delay() {
        return delayBetweenRequests == null || delayBetweenRequests.compareTo(MIN_DELAY) < 0
            ? MIN_DELAY : delayBetweenRequests;
    }

    /**
     * {@code fulla.import.min-run-interval}: 6 h when not set, never below 10 min. Overrides the
     * record accessor, so every caller gets the clamped value.
     */
    @Override
    public Duration minRunInterval() {
        if (minRunInterval == null) {
            return DEFAULT_RUN_INTERVAL;
        }
        return minRunInterval.compareTo(MIN_RUN_INTERVAL) < 0 ? MIN_RUN_INTERVAL : minRunInterval;
    }

    int maxProducts() {
        return maxProductsPerSource == null ? MAX_PRODUCTS : Math.min(Math.max(maxProductsPerSource, 0), MAX_PRODUCTS);
    }

    /**
     * {@code fulla.import.max-products-per-collection}: 15 when not set, at least 1 and never
     * more than {@link #maxProducts()}.
     */
    int maxPerCollection() {
        int configured = maxProductsPerCollection == null ? DEFAULT_PRODUCTS_PER_COLLECTION : maxProductsPerCollection;
        return Math.min(Math.max(configured, 1), Math.max(maxProducts(), 1));
    }

    int maxRequests() {
        return maxRequestsPerSource == null ? MAX_REQUESTS : Math.min(Math.max(maxRequestsPerSource, 1), MAX_REQUESTS);
    }
}
