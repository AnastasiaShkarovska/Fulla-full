package ua.fulla.catalogimport;

import java.io.IOException;
import java.io.StringReader;
import java.net.URI;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.Comparator;
import java.util.HashMap;
import java.util.HexFormat;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;
import java.util.stream.Collectors;
import javax.xml.stream.XMLInputFactory;
import javax.xml.stream.XMLStreamConstants;
import javax.xml.stream.XMLStreamException;
import javax.xml.stream.XMLStreamReader;
import org.jsoup.Jsoup;
import org.jsoup.nodes.Document;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import ua.fulla.common.SiteDomain;

/**
 * The one generic importer of a brand's own site (ADR-0017); no site-specific parsers. The
 * first source that yields products wins:
 * <ol>
 *   <li>the brand's feed ({@code feedUrl}, Google/Facebook XML, {@link MerchantFeed});</li>
 *   <li>Shopify {@code /products.json} ({@link ShopifyProducts});</li>
 *   <li>{@code /sitemap.xml} (and a sitemap index) → product pages → JSON-LD ({@link JsonLdProducts}).</li>
 * </ol>
 * Every item's {@code externalId} is the path (+ a non-tracking query) of its product URL, so the
 * same product gets the same ID whichever source found it.
 *
 * <p>Also the importer of the single-brand sources of the demo import (ADR-0014): those are
 * created by {@link #demoSource} with their own {@code catalog_sources.code} and, like One By One
 * and Cher'17, at most {@link ImportProperties#MAX_PRODUCTS_PER_BRAND} products per run.
 */
class GenericSiteImporter implements CatalogImporter {

    private static final Logger log = LoggerFactory.getLogger(GenericSiteImporter.class);

    static final String CODE = "brand-site";
    static final long FEED_MAX_BYTES = 30L * 1024 * 1024;
    static final long JSON_MAX_BYTES = 10L * 1024 * 1024;
    static final long SITEMAP_MAX_BYTES = 30L * 1024 * 1024;
    static final long PAGE_MAX_BYTES = 3L * 1024 * 1024;
    /** At most this many child sitemaps of a sitemap index are read. */
    static final int MAX_SITEMAPS = 5;
    /** One page of {@code products.json}; a full page means the listing may go on. */
    static final int SHOPIFY_PAGE = 250;
    static final String DEFAULT_SITEMAP = "/sitemap.xml";

    private final String code;
    private final URI baseUrl;
    private final String feedUrl;
    private final String brandName;
    /** Upper bound on {@code maxProducts} of {@link #fetch}. */
    private final int productCap;
    /** The sitemap read in step 3: {@code /sitemap.xml} unless the source config names another path. */
    private final String sitemapPath;
    /**
     * A demo source (ADR-0014): in step 3 a sold-out product page is skipped and doesn't use up
     * one of the few product slots, so the run keeps reading until it finds products in stock
     * (still within the request cap).
     */
    private final boolean demo;

    /** A brand's own site (ADR-0017). @param feedUrl the brand's feed on its own domain, or null */
    GenericSiteImporter(URI baseUrl, String feedUrl, String brandName) {
        this(CODE, baseUrl, feedUrl, brandName, Integer.MAX_VALUE, null, false);
    }

    private GenericSiteImporter(String code, URI baseUrl, String feedUrl, String brandName, int productCap,
            String sitemapPath, boolean demo) {
        this.code = code;
        this.baseUrl = baseUrl;
        this.feedUrl = feedUrl;
        this.brandName = brandName;
        this.productCap = productCap;
        this.sitemapPath = sitemapPath == null ? DEFAULT_SITEMAP : sitemapPath;
        this.demo = demo;
    }

    /** A single-brand source of the demo import (ADR-0014), configured in {@code fulla.import.sources}. */
    static GenericSiteImporter demoSource(String code, URI baseUrl, String brandName) {
        return demoSource(code, baseUrl, brandName, null);
    }

    /**
     * @param sitemapPath the source's {@code sitemap-path} (a path on {@code baseUrl}, validated by
     *                    {@link ImportProperties.Source}), or null for {@code /sitemap.xml}
     */
    static GenericSiteImporter demoSource(String code, URI baseUrl, String brandName, String sitemapPath) {
        return new GenericSiteImporter(code, baseUrl, null, brandName, ImportProperties.MAX_PRODUCTS_PER_BRAND,
            sitemapPath, true);
    }

    @Override
    public String code() {
        return code;
    }

    @Override
    public URI baseUrl() {
        return baseUrl;
    }

    /**
     * Tries the sources in order. An empty batch ({@code method == null}) means no source had
     * products. Network errors of one source let the next one try; when no source worked and one
     * of them failed on the network, that error is thrown (the site is unreachable).
     */
    @Override
    public ImportBatch fetch(PoliteFetcher fetcher, int requestedMax) throws IOException {
        int maxProducts = Math.min(requestedMax, productCap);
        IOException lastError = null;
        if (feedUrl != null) {
            try {
                ImportBatch feed = fromFeed(fetcher, maxProducts);
                if (feed != null) {
                    return feed;
                }
            } catch (UnsafeUrlException e) {
                throw e;
            } catch (IOException e) {
                log.info("Brand feed {} not read: {}", feedUrl, e.getMessage());
                lastError = e;
            }
        }
        try {
            ImportBatch shopify = fromShopify(fetcher, maxProducts);
            if (shopify != null) {
                return shopify;
            }
        } catch (UnsafeUrlException e) {
            throw e;
        } catch (IOException e) {
            lastError = e;
        }
        try {
            ImportBatch sitemap = fromSitemap(fetcher, maxProducts);
            if (sitemap != null) {
                return sitemap;
            }
        } catch (UnsafeUrlException e) {
            throw e;
        } catch (IOException e) {
            lastError = e;
        }
        if (lastError != null) {
            throw lastError;
        }
        return new ImportBatch(List.of(), false, Set.of(), null, null, 0);
    }

    // ---------- 1. the brand's feed ----------

    private ImportBatch fromFeed(PoliteFetcher fetcher, int maxProducts) throws IOException {
        MerchantFeed.Parsed parsed = fetcher.getStream(feedUrl, FEED_MAX_BYTES,
            body -> MerchantFeed.parse(body, maxProducts, maxProducts, true, (brand, type) -> brandName));
        if (parsed == null || parsed.links().isEmpty()) {
            return null;
        }
        Set<String> listed = parsed.links().stream().map(GenericSiteImporter::externalIdFor)
            .collect(Collectors.toCollection(LinkedHashSet::new));
        return new ImportBatch(rekey(parsed.items()), true, listed, "feed", feedUrl, parsed.skipped());
    }

    // ---------- 2. Shopify ----------

    private ImportBatch fromShopify(PoliteFetcher fetcher, int maxProducts) throws IOException {
        String url = baseUrl.resolve("/products.json?limit=" + SHOPIFY_PAGE).toString();
        String json = fetcher.getText(url, JSON_MAX_BYTES);
        if (json == null) {
            return null;
        }
        ShopifyProducts.Parsed parsed = ShopifyProducts.parse(json, baseUrl, brandName, maxProducts);
        if (parsed == null || parsed.links().isEmpty()) {
            return null;
        }
        Set<String> listed = parsed.links().stream().map(GenericSiteImporter::externalIdFor)
            .collect(Collectors.toCollection(LinkedHashSet::new));
        // A full page: there may be a second one, so the listing is not complete.
        boolean complete = parsed.total() < SHOPIFY_PAGE;
        return new ImportBatch(rekey(parsed.items()), complete, listed, "shopify", url, parsed.skipped());
    }

    // ---------- 3. sitemap + JSON-LD ----------

    private ImportBatch fromSitemap(PoliteFetcher fetcher, int maxProducts) throws IOException {
        String xml = fetcher.getText(baseUrl.resolve(sitemapPath).toString(), SITEMAP_MAX_BYTES);
        if (xml == null) {
            return null;
        }
        Sitemap root = Sitemap.parse(xml);
        List<String> urls = new ArrayList<>(root.urls());
        Map<String, String> lastmods = new HashMap<>(root.lastmods());
        boolean listingComplete = true;
        if (!root.sitemaps().isEmpty()) {
            List<String> children = root.sitemaps().stream().filter(this::isOwnHttps).toList();
            List<String> productMaps = children.stream()
                .filter(u -> u.toLowerCase(Locale.ROOT).contains("product")).toList();
            List<String> toRead = productMaps.isEmpty() ? children : productMaps;
            if (toRead.size() > MAX_SITEMAPS) {
                listingComplete = false;
                toRead = toRead.subList(0, MAX_SITEMAPS);
            }
            for (String child : toRead) {
                try {
                    String childXml = fetcher.getText(child, SITEMAP_MAX_BYTES);
                    if (childXml == null) {
                        listingComplete = false;
                        continue;
                    }
                    Sitemap childMap = Sitemap.parse(childXml);
                    urls.addAll(childMap.urls());
                    childMap.lastmods().forEach(lastmods::putIfAbsent);
                } catch (UnsafeUrlException | SourceStoppedException e) {
                    throw e;
                } catch (IOException e) {
                    log.info("Sitemap {} not read: {}", child, e.getMessage());
                    listingComplete = false;
                }
            }
        }
        List<String> candidates = newestFirst(productPages(urls), lastmods);
        if (candidates.isEmpty()) {
            return null;
        }

        List<ImportedItem> items = new ArrayList<>();
        DuplicateFilter duplicates = new DuplicateFilter();
        int skipped = 0;
        for (String url : candidates) {
            if (items.size() >= maxProducts || !fetcher.hasRequestBudget()) {
                break;
            }
            try {
                String html = fetcher.getText(url, PAGE_MAX_BYTES);
                if (html == null) {
                    continue;
                }
                Document doc = Jsoup.parse(html, url);
                var item = JsonLdProducts.parse(doc, url, brandName, externalIdFor(url));
                if (item.isEmpty()) {
                    if (JsonLdProducts.findProduct(doc) != null) {
                        skipped++; // a product, but not clothing / not UAH / incomplete
                    }
                } else if (!duplicates.firstTime(item.get().externalId(), JsonLdProducts.canonicalUrl(doc, url),
                        JsonLdProducts.sku(JsonLdProducts.findProduct(doc)))) {
                    log.info("Page {} skipped: the same product as an earlier page", url);
                } else if (demo && !item.get().available()) {
                    skipped++; // sold out: the few demo slots go to products in stock
                } else {
                    items.add(item.get());
                }
            } catch (SourceStoppedException e) {
                log.info("Site stopped the import: {}", e.getMessage());
                break;
            } catch (IOException e) {
                // One broken page doesn't stop the import; it is still listed, so it isn't hidden.
                log.info("Page {} skipped: {}", url, e.getMessage());
            }
        }
        Set<String> listed = candidates.stream().map(GenericSiteImporter::externalIdFor)
            .collect(Collectors.toCollection(LinkedHashSet::new));
        if (items.isEmpty() && skipped == 0) {
            return null;
        }
        return new ImportBatch(items, listingComplete, listed, "sitemap", null, skipped);
    }

    /**
     * The newest {@code <lastmod>} first, so a run reads the current collection rather than the
     * oldest pages (One By One, Cher'17 and Andre Tan are read the same way). Pages without a
     * date keep their sitemap order after the dated ones; with no dates at all nothing moves.
     */
    static List<String> newestFirst(List<String> urls, Map<String, String> lastmods) {
        List<String> sorted = new ArrayList<>(urls);
        sorted.sort(Comparator.comparing((String url) -> lastmods.getOrDefault(url, "")).reversed());
        return sorted;
    }

    /**
     * Pages of the own domain without a query. If some URLs look like product pages
     * ({@code /product…}, {@code /p/…}), only those; else the URLs with an image; else all.
     */
    private List<String> productPages(List<String> urls) {
        List<String> own = urls.stream().distinct().filter(this::isOwnHttps)
            .filter(u -> ImportText.parse(u).getRawQuery() == null).toList();
        List<String> products = own.stream().filter(u -> {
            String path = ImportText.parse(u).getRawPath().toLowerCase(Locale.ROOT);
            return path.contains("/product") || path.contains("/p/");
        }).toList();
        return products.isEmpty() ? own : products;
    }

    private boolean isOwnHttps(String url) {
        URI uri = ImportText.parse(url);
        return uri != null && "https".equalsIgnoreCase(uri.getScheme()) && uri.getHost() != null
            && SiteDomain.covers(SiteDomain.ofHost(baseUrl.getHost()), uri.getHost());
    }

    // ---------- IDs ----------

    private static List<ImportedItem> rekey(List<ImportedItem> items) {
        return items.stream().map(item -> new ImportedItem(externalIdFor(item.productUrl()), item.brandName(),
            item.name(), item.priceUah(), item.photoUrl(), item.productUrl(), item.available(), item.sizes(),
            item.colors(), item.material(), item.description(), item.sourceCategories())).toList();
    }

    /**
     * The product's ID within the brand: the URL path without a trailing slash, plus the query
     * without tracking and variant parameters ({@code utm_*}, {@code variant}, …). Longer than
     * 100 characters → {@code sha256:} + the hash of that text.
     */
    static String externalIdFor(String url) {
        URI uri = ImportText.parse(url);
        String path = uri == null || uri.getRawPath() == null || uri.getRawPath().isEmpty() ? "/" : uri.getRawPath();
        if (path.length() > 1 && path.endsWith("/")) {
            path = path.substring(0, path.length() - 1);
        }
        String query = uri == null || uri.getRawQuery() == null ? "" : Arrays.stream(uri.getRawQuery().split("&"))
            .filter(pair -> !pair.isEmpty() && !isIgnoredParam(pair))
            .collect(Collectors.joining("&"));
        String id = query.isEmpty() ? path : path + "?" + query;
        if (id.length() <= ImportText.EXTERNAL_ID_MAX) {
            return id;
        }
        try {
            byte[] hash = MessageDigest.getInstance("SHA-256").digest(id.getBytes(StandardCharsets.UTF_8));
            return "sha256:" + HexFormat.of().formatHex(hash);
        } catch (NoSuchAlgorithmException e) {
            throw new IllegalStateException(e);
        }
    }

    private static boolean isIgnoredParam(String pair) {
        int equals = pair.indexOf('=');
        String key = (equals < 0 ? pair : pair.substring(0, equals)).toLowerCase(Locale.ROOT);
        return key.startsWith("utm_") || key.equals("variant") || key.equals("fbclid") || key.equals("gclid")
            || key.equals("srsltid");
    }

    /**
     * {@code <sitemapindex>} children and {@code <urlset>} page URLs of one sitemap file, with each
     * page's {@code <lastmod>} text where there is one (ISO 8601, so the text sorts by date).
     */
    record Sitemap(List<String> sitemaps, List<String> urls, Map<String, String> lastmods) {

        static Sitemap parse(String xml) throws IOException {
            XMLInputFactory factory = XMLInputFactory.newFactory();
            factory.setProperty(XMLInputFactory.SUPPORT_DTD, false);
            factory.setProperty(XMLInputFactory.IS_SUPPORTING_EXTERNAL_ENTITIES, false);
            factory.setProperty(XMLInputFactory.IS_COALESCING, true);
            List<String> sitemaps = new ArrayList<>();
            List<String> urls = new ArrayList<>();
            Map<String, String> lastmods = new HashMap<>();
            try {
                XMLStreamReader reader = factory.createXMLStreamReader(new StringReader(xml));
                try {
                    String parent = null;
                    String page = null; // the <loc> of the current <url>, for its <lastmod>
                    while (reader.hasNext()) {
                        int event = reader.next();
                        if (event == XMLStreamConstants.START_ELEMENT) {
                            String name = reader.getLocalName();
                            if (name.equals("sitemap") || name.equals("url")) {
                                parent = name;
                                page = null;
                            } else if (name.equals("loc") && parent != null) {
                                String loc = ImportText.clean(reader.getElementText());
                                if (loc != null) {
                                    (parent.equals("sitemap") ? sitemaps : urls).add(loc);
                                    page = parent.equals("url") ? loc : null;
                                }
                                parent = null; // only the first <loc>; image:loc etc. are not pages
                            } else if (name.equals("lastmod") && page != null) {
                                String lastmod = ImportText.clean(reader.getElementText());
                                if (lastmod != null) {
                                    lastmods.putIfAbsent(page, lastmod);
                                }
                            }
                        } else if (event == XMLStreamConstants.END_ELEMENT && reader.getLocalName().equals("url")) {
                            page = null;
                        }
                    }
                } finally {
                    reader.close();
                }
            } catch (XMLStreamException e) {
                throw new IOException("sitemap is not valid XML: " + e.getMessage(), e);
            }
            return new Sitemap(sitemaps, urls, lastmods);
        }
    }
}
