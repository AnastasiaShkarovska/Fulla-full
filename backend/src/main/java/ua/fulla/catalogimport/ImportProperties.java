package ua.fulla.catalogimport;

import java.net.URI;
import java.net.URISyntaxException;
import java.time.Duration;
import java.util.HashSet;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;
import java.util.regex.Pattern;
import org.springframework.boot.context.properties.ConfigurationProperties;
import ua.fulla.products.ProductGender;

/**
 * {@code fulla.import.*} from application-dev.yml (ADR-0014, addenda 2026-12-01 and 2026-12-02).
 * A source's catalogue is walked over several runs, each run within a budget of requests and time,
 * and the next run goes on where the last one stopped — until the source has
 * {@code max-products-per-source} Published cards (300 by default; 0 = the whole catalogue), or
 * the source's own value in {@code max-products-per-source-overrides}. A marketplace with a fixed
 * list of {@code collections} (Всі. Свої, ADR-0014 addendum 2026-12-03) has no source cap at all:
 * at most {@code max-per-collection} cards of each listed collection.
 * The politeness limits are applied on top of whatever is configured: ≥ 2 s between requests,
 * ≤ {@value #MAX_REQUESTS_HARD} requests and ≤ 30 min per source and run, ≥ 10 min between two runs
 * of one source (6 h by default once a pass is done, {@code continue-interval} while one is going).
 * The sources are a list in the config only, never entered through the API or UI; an invalid
 * source stops the start (the constructor throws while Spring binds the settings).
 */
@ConfigurationProperties("fulla.import")
record ImportProperties(
        boolean enabled,
        Duration delayBetweenRequests,
        Integer maxRequestsPerRun,
        Duration maxRunDuration,
        Duration minRunInterval,
        Duration continueInterval,
        Integer maxProductsPerSource,
        Map<String, Integer> maxProductsPerSourceOverrides,
        List<Source> sources) {

    static final Duration MIN_DELAY = Duration.ofSeconds(2);
    /** Requests of one source in one run when not configured. */
    static final int DEFAULT_REQUESTS = 300;
    /** Never more requests of one source in one run, whatever is configured. */
    static final int MAX_REQUESTS_HARD = 1000;
    /** Time of one source's run when not configured. */
    static final Duration DEFAULT_RUN_DURATION = Duration.ofMinutes(15);
    /** Never a longer run of one source, whatever is configured. */
    static final Duration MAX_RUN_DURATION = Duration.ofMinutes(30);
    /** T-18: a source whose pass is done runs at most once per this interval unless configured otherwise. */
    static final Duration DEFAULT_RUN_INTERVAL = Duration.ofHours(6);
    /** Lower bound of both intervals: a source is never fetched more often. */
    static final Duration MIN_RUN_INTERVAL = Duration.ofMinutes(10);

    /** {@code catalog_sources.code}: the same rule as the DB {@code CHECK} and column length. */
    static final Pattern CODE = Pattern.compile("^[a-z0-9-]+$");
    static final int CODE_MAX = 30;
    /** {@code sitemap-path}: a plain path on the source's own origin (no query, no host). */
    static final Pattern SITEMAP_PATH = Pattern.compile("^/[A-Za-z0-9._/-]+$");
    static final int SITEMAP_PATH_MAX = 100;

    /**
     * Published cards of one source when {@code max-products-per-source} is not set (ADR-0014,
     * addendum 2026-12-02); {@code 0} = no cap, the whole catalogue (addendum 2026-12-01).
     */
    static final int DEFAULT_MAX_PRODUCTS = 300;

    ImportProperties {
        if (maxProductsPerSource != null && maxProductsPerSource < 0) {
            throw new IllegalArgumentException("fulla.import.max-products-per-source must be 0 (no cap) or more, got "
                + maxProductsPerSource);
        }
        maxProductsPerSourceOverrides = maxProductsPerSourceOverrides == null
            ? Map.of() : Map.copyOf(maxProductsPerSourceOverrides);
        maxProductsPerSourceOverrides.forEach((code, cap) -> {
            if (cap == null || cap < 0) {
                throw new IllegalArgumentException("fulla.import.max-products-per-source-overrides." + code
                    + " must be 0 (no cap) or more, got " + cap);
            }
        });
        sources = sources == null ? List.of() : List.copyOf(sources);
        Set<String> codes = new HashSet<>();
        for (Source source : sources) {
            if (!codes.add(source.code())) {
                throw new IllegalArgumentException("fulla.import.sources: code '" + source.code() + "' is used twice");
            }
            // ADR-0014 addendum 2026-12-03: a source read by its fixed collections takes no source
            // cap (with 300 Всі. Свої lost most of its collections); its size is collections × max-per-collection.
            if (source.byCollections() && maxProductsPerSourceOverrides.containsKey(source.code())) {
                throw new IllegalArgumentException("fulla.import.max-products-per-source-overrides." + source.code()
                    + ": the source is read by its collections (max-per-collection), it takes no source cap");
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
     * @param collections optional, {@code vsisvoi-feed} only (ADR-0014 and ADR-0020, addenda
     *                    2026-12-03): the fixed list of the marketplace's collections ({@code g:brand}
     *                    values of the feed, 2–50 characters, each once) whose cards are imported;
     *                    the others are not. Such a source takes no source cap.
     * @param maxPerCollection with {@code collections} only: the most cards per collection
     *                    ({@value #DEFAULT_PER_COLLECTION} when not set, 1 … {@value #MAX_PER_COLLECTION})
     * @param defaultGender optional: {@code women} or {@code men} for a brand that sells only that
     *                    gender — every card of the source gets it, whatever its texts say
     *                    (GenderClassifier decides only without it). Never a card the brand set
     *                    by hand. Not for a marketplace (its brands differ).
     * @param logoUrl     optional: the brand's logo as an absolute {@code https://} URL, for a site
     *                    whose logo the automatic search can't open (e.g. Gepur: on the image host
     *                    {@code img.gepur.com}, which the import never requests). Stored as a URL
     *                    on every start (never downloaded) and the run's own logo search is skipped
     */
    record Source(String code, String url, String brandName, SourceType type, String sitemapPath,
            String logoBackground, List<String> collections, Integer maxPerCollection,
            ProductGender defaultGender, String logoUrl) {

        static final int DEFAULT_PER_COLLECTION = 15;
        static final int MAX_PER_COLLECTION = 100;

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
            if (defaultGender == ProductGender.UNISEX) {
                throw new IllegalArgumentException(
                    "fulla.import.sources: default-gender of '" + code + "' must be women or men");
            }
            if (defaultGender != null && type == SourceType.VSISVOI_FEED) {
                throw new IllegalArgumentException(
                    "fulla.import.sources: default-gender of '" + code + "' is not for a marketplace");
            }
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
            logoUrl = logoUrl == null || logoUrl.isBlank() ? null : logoUrl.strip();
            if (logoUrl != null && !isLogoUrl(logoUrl)) {
                throw new IllegalArgumentException("fulla.import.sources: logo-url of '" + code
                    + "' must be an absolute https:// URL, got '" + logoUrl + "'");
            }
            collections = collections(code, type, collections);
            if (collections.isEmpty()) {
                if (maxPerCollection != null) {
                    throw new IllegalArgumentException(
                        "fulla.import.sources: max-per-collection of '" + code + "' needs a list of collections");
                }
            } else {
                maxPerCollection = maxPerCollection == null ? DEFAULT_PER_COLLECTION : maxPerCollection;
                if (maxPerCollection < 1 || maxPerCollection > MAX_PER_COLLECTION) {
                    throw new IllegalArgumentException("fulla.import.sources: max-per-collection of '" + code
                        + "' must be 1 … " + MAX_PER_COLLECTION + ", got " + maxPerCollection);
                }
            }
        }

        /** An absolute {@code https://} URL with a host, no user info, at most 2048 characters. */
        private static boolean isLogoUrl(String value) {
            if (value.length() > 2048) {
                return false;
            }
            try {
                URI uri = new URI(value);
                return "https".equalsIgnoreCase(uri.getScheme()) && uri.getHost() != null
                    && uri.getRawUserInfo() == null;
            } catch (URISyntaxException e) {
                return false;
            }
        }

        private static List<String> collections(String code, SourceType type, List<String> listed) {
            if (listed == null || listed.isEmpty()) {
                return List.of();
            }
            if (type != SourceType.VSISVOI_FEED) {
                throw new IllegalArgumentException(
                    "fulla.import.sources: collections of '" + code + "' are only for type vsisvoi-feed");
            }
            Set<String> seen = new HashSet<>();
            List<String> names = new java.util.ArrayList<>();
            for (String name : listed) {
                String clean = name == null ? "" : name.strip();
                if (clean.length() < 2 || clean.length() > 50) {
                    throw new IllegalArgumentException("fulla.import.sources: a collection of '" + code
                        + "' must have 2–50 characters, got '" + name + "'");
                }
                if (!seen.add(clean.toLowerCase(Locale.ROOT))) {
                    throw new IllegalArgumentException(
                        "fulla.import.sources: collection '" + clean + "' of '" + code + "' is listed twice");
                }
                names.add(clean);
            }
            return List.copyOf(names);
        }

        /** Read by its fixed list of collections (no source cap). */
        boolean byCollections() {
            return !collections.isEmpty();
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
     * {@code fulla.import.min-run-interval}: between two runs of a source whose pass is done (the
     * update runs). 6 h when not set, never below 10 min. Overrides the record accessor, so every
     * caller gets the clamped value.
     */
    @Override
    public Duration minRunInterval() {
        if (minRunInterval == null) {
            return DEFAULT_RUN_INTERVAL;
        }
        return minRunInterval.compareTo(MIN_RUN_INTERVAL) < 0 ? MIN_RUN_INTERVAL : minRunInterval;
    }

    /**
     * {@code fulla.import.continue-interval}: between two runs while a pass over the catalogue is
     * not done yet. The update interval when not set; never below 10 min, never above it.
     */
    @Override
    public Duration continueInterval() {
        Duration update = minRunInterval();
        if (continueInterval == null || continueInterval.compareTo(update) > 0) {
            return update;
        }
        return continueInterval.compareTo(MIN_RUN_INTERVAL) < 0 ? MIN_RUN_INTERVAL : continueInterval;
    }

    /**
     * {@code fulla.import.max-products-per-source}: the most Published cards one source may have;
     * 300 when not set, 0 = no cap. A negative value stops the start (checked above). Overrides the
     * record accessor, so every caller gets the default.
     */
    @Override
    public Integer maxProductsPerSource() {
        return maxProductsPerSource == null ? DEFAULT_MAX_PRODUCTS : maxProductsPerSource;
    }

    /**
     * The cap of one source (ADR-0014, addendum 2026-12-02 (5)): 0 (none) for a source read by its
     * collections (addendum 2026-12-03), else its value in
     * {@code fulla.import.max-products-per-source-overrides}, else {@link #maxProductsPerSource()}.
     */
    int maxProductsPerSource(String code) {
        if (sources.stream().anyMatch(source -> source.code().equals(code) && source.byCollections())) {
            return 0; // its collections bound it (ADR-0014, addendum 2026-12-03)
        }
        Integer own = maxProductsPerSourceOverrides.get(code);
        return own != null ? own : maxProductsPerSource();
    }

    /** {@code fulla.import.max-requests-per-run}: 300 when not set, 1 … 1000. */
    int maxRequests() {
        return maxRequestsPerRun == null ? DEFAULT_REQUESTS : Math.min(Math.max(maxRequestsPerRun, 1), MAX_REQUESTS_HARD);
    }

    /** {@code fulla.import.max-run-duration}: 15 min when not set, 1 … 30 min. */
    @Override
    public Duration maxRunDuration() {
        if (maxRunDuration == null) {
            return DEFAULT_RUN_DURATION;
        }
        if (maxRunDuration.compareTo(Duration.ofMinutes(1)) < 0) {
            return Duration.ofMinutes(1);
        }
        return maxRunDuration.compareTo(MAX_RUN_DURATION) > 0 ? MAX_RUN_DURATION : maxRunDuration;
    }
}
