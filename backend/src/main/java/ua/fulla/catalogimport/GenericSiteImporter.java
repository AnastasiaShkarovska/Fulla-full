package ua.fulla.catalogimport;

import java.io.ByteArrayInputStream;
import java.io.IOException;
import java.io.InputStream;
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
 * created by {@link #demoSource} with their own {@code catalog_sources.code} and read whole, over
 * several runs, by {@link #crawl}: Shopify {@code products.json} page by page, else the sitemap
 * with {@link SitemapCrawl} (ADR-0014, addendum 2026-12-01).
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

    /** The sitemap read in step 3: {@code /sitemap.xml} unless the source config names another path. */
    private final String sitemapPath;

    /** A brand's own site (ADR-0017). @param feedUrl the brand's feed (its domain, or another host once verified), or null */
    GenericSiteImporter(URI baseUrl, String feedUrl, String brandName) {
        this(CODE, baseUrl, feedUrl, brandName, null);
    }

    private GenericSiteImporter(String code, URI baseUrl, String feedUrl, String brandName, String sitemapPath) {
        this.code = code;
        this.baseUrl = baseUrl;
        this.feedUrl = feedUrl;
        this.brandName = brandName;
        this.sitemapPath = sitemapPath == null ? DEFAULT_SITEMAP : sitemapPath;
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
        return new GenericSiteImporter(code, baseUrl, null, brandName, sitemapPath);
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
    /** The cursor of a Shopify pass: {@code shopify|<next page>}. */
    static final String SHOPIFY_CURSOR = "shopify|";
    /** A demo source may list its products in several child sitemaps: all of them are read. */
    static final int MAX_DEMO_SITEMAPS = 50;

    /**
     * The whole catalogue of a demo source (ADR-0014, addendum 2026-12-01). A Shopify shop:
     * {@code products.json} 250 at a time from the cursor's page, until a page is not full (the
     * pass is complete) or the budget is used up. Otherwise the sitemap (all its child sitemaps),
     * walked by {@link SitemapCrawl}.
     */
    @Override
    public void crawl(PoliteFetcher fetcher, Crawl crawl) throws IOException {
        String cursor = crawl.cursor();
        if (cursor == null || cursor.startsWith(SHOPIFY_CURSOR)) {
            int page = 1;
            if (cursor != null) {
                try {
                    page = Math.max(1, Integer.parseInt(cursor.substring(SHOPIFY_CURSOR.length())));
                } catch (NumberFormatException e) {
                    page = 1;
                }
            }
            if (crawlShopify(fetcher, crawl, page)) {
                return;
            }
        }
        Listing listing = sitemapListing(fetcher, MAX_DEMO_SITEMAPS);
        if (listing == null) {
            throw new IOException("Neither products.json nor a sitemap with product pages");
        }
        SitemapCrawl.run(fetcher, listing.entries(), listing.complete(), crawl, this::readPage, code);
    }

    /**
     * The path of a {@code products.json} page. The first page has no {@code page} parameter:
     * Shopify robots.txt files often say {@code Disallow: /*&page=} (Gunia Project does), and
     * with the parameter even page 1 was refused, so the import fell back to the sitemap's
     * product pages, which the shop answers with 429. Later pages need it; where robots.txt
     * forbids them they are skipped (the pass ends with what page 1 gave, hiding nothing).
     */
    static String shopifyPage(int page) {
        String first = "/products.json?limit=" + SHOPIFY_PAGE;
        return page <= 1 ? first : first + "&page=" + page;
    }

    /** False when the site is not a Shopify shop (its first page is not a {@code products.json}). */
    private boolean crawlShopify(PoliteFetcher fetcher, Crawl crawl, int firstPage) throws IOException {
        for (int page = firstPage; ; page++) {
            if (!fetcher.hasRequestBudget()) {
                crawl.stopAt(SHOPIFY_CURSOR + page);
                return true;
            }
            String json;
            try {
                json = fetcher.getText(baseUrl.resolve(shopifyPage(page)).toString(), JSON_MAX_BYTES);
            } catch (SourceStoppedException e) {
                log.warn("{}: the site stopped the run: {}", code, e.getMessage());
                crawl.markIncomplete();
                crawl.stopAt(SHOPIFY_CURSOR + page);
                return true;
            }
            ShopifyProducts.Parsed parsed = json == null ? null : ShopifyProducts.parse(json, baseUrl, brandName,
                Integer.MAX_VALUE);
            if (parsed == null) {
                if (page == firstPage && firstPage == 1) {
                    return false;
                }
                crawl.markIncomplete(); // a later page is gone or broken: end the pass, hide nothing
                crawl.completePass();
                return true;
            }
            for (ImportedItem item : rekey(parsed.items())) {
                crawl.store(item, item.productUrl(), null);
            }
            if (parsed.total() < SHOPIFY_PAGE) {
                crawl.completePass();
                return true;
            }
        }
    }

    /** One product page of a demo sitemap source: the JSON-LD product (+ the page's own size data). */
    private java.util.Optional<SitemapCrawl.Page> readPage(String html, String url) {
        Document doc = Jsoup.parse(html, url);
        return JsonLdProducts.parse(doc, url, brandName, externalIdFor(url)).map(item -> new SitemapCrawl.Page(item,
            JsonLdProducts.canonicalUrl(doc, url), JsonLdProducts.sku(JsonLdProducts.findProduct(doc))));
    }

    /** One brand import (ADR-0017): at most {@code maxProducts} products, from the first source that has some. */
    public ImportBatch fetch(PoliteFetcher fetcher, int maxProducts) throws IOException {
        return fetch(fetcher, fetcher, FeedValidators.NONE, maxProducts);
    }

    /**
     * The same, the feed read by {@code feedFetcher} (the site's own fetcher, or for a feed on
     * another host {@link SiteFetcherFactory#forExternalFeed}) as a conditional request with
     * {@code validators} (ADR-0017, addendum 2026-12-02 (4)). A {@code 304} answer is
     * {@link ImportBatch#notModified()}: the site is not read either.
     */
    ImportBatch fetch(PoliteFetcher fetcher, PoliteFetcher feedFetcher, FeedValidators validators, int maxProducts)
            throws IOException {
        IOException lastError = null;
        if (feedUrl != null) {
            try {
                ImportBatch feed = fromFeed(feedFetcher, validators);
                if (feed != null) {
                    return feed;
                }
            } catch (UnsafeUrlException | UnsupportedFeedException e) {
                // A feed of another format is the brand's mistake to fix, not a reason to read the
                // site instead without saying so.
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

    /**
     * The brand's feed, whole (ADR-0017, addendum 2026-12-02): it is one file (≤ 30 MB), so every
     * product in it is imported — no product cap, unlike the site's pages. Null when the feed is
     * gone (404) or disallowed; {@link UnsupportedFeedException} when it was read but is not a
     * Google Merchant / Facebook XML feed (Rozetka/Prom YML, CSV, an HTML page).
     */
    private ImportBatch fromFeed(PoliteFetcher fetcher, FeedValidators validators) throws IOException {
        // Read once (one polite request); the format is told by the XML root (ADR-0017, addendum
        // 2026-12-02 (2)): <yml_catalog> = Rozetka / Prom YML, <rss> / <feed> = Google / Facebook.
        PoliteFetcher.Fetched<byte[]> fetched;
        try {
            fetched = fetcher.getConditional(feedUrl, FEED_MAX_BYTES, validators.etag(), validators.lastModified(),
                InputStream::readAllBytes);
        } catch (PoliteFetcher.ContentTypeException e) {
            throw new UnsupportedFeedException("The feed is not XML: " + e.getMessage(), null);
        }
        if (fetched == null) {
            return null;
        }
        if (fetched.notModified()) {
            return ImportBatch.feedNotModified(feedUrl, validators);
        }
        byte[] body = fetched.body();
        boolean yml = YmlFeed.ROOT.equals(FeedFormat.root(body));
        MerchantFeed.Parsed parsed;
        try {
            parsed = yml
                ? YmlFeed.parse(new ByteArrayInputStream(body), Integer.MAX_VALUE, (vendor, path) -> brandName)
                : MerchantFeed.parse(new ByteArrayInputStream(body), Integer.MAX_VALUE, Integer.MAX_VALUE, true,
                    (brand, type) -> brandName);
        } catch (IOException e) {
            if (e.getCause() instanceof XMLStreamException) {
                throw new UnsupportedFeedException("The feed is not XML: " + e.getMessage(), null);
            }
            throw e;
        }
        String root = parsed.report().root();
        if (!yml && parsed.report().total() == 0 && !"rss".equals(root) && !"feed".equals(root)) {
            throw new UnsupportedFeedException("Not a Google Merchant / Facebook / YML feed (root <" + root + ">)",
                root);
        }
        if (parsed.links().isEmpty()) {
            return null;
        }
        Set<String> listed = parsed.links().stream().map(GenericSiteImporter::externalIdFor)
            .collect(Collectors.toCollection(LinkedHashSet::new));
        return new ImportBatch(rekey(parsed.items()), true, listed, yml ? "yml" : "feed", feedUrl,
            parsed.skipped(), parsed.report(), new FeedValidators(fetched.etag(), fetched.lastModified()), false);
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

    /** The product pages of a sitemap (and its child sitemaps) with their lastmods, newest first. */
    record Listing(List<SitemapCrawl.Entry> entries, boolean complete) {}

    /**
     * Reads {@code sitemapPath} and, for a sitemap index, up to {@code maxSitemaps} of its child
     * sitemaps (the product ones when named so). Null when there is no sitemap or it lists no
     * product page; {@code complete} is false when a child sitemap was left out or not read.
     */
    Listing sitemapListing(PoliteFetcher fetcher, int maxSitemaps) throws IOException {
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
            if (toRead.size() > maxSitemaps) {
                listingComplete = false;
                toRead = toRead.subList(0, maxSitemaps);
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
        return new Listing(candidates.stream().map(url -> new SitemapCrawl.Entry(url, lastmods.get(url))).toList(),
            listingComplete);
    }

    private ImportBatch fromSitemap(PoliteFetcher fetcher, int maxProducts) throws IOException {
        Listing listing = sitemapListing(fetcher, MAX_SITEMAPS);
        if (listing == null) {
            return null;
        }
        List<String> candidates = listing.entries().stream().map(SitemapCrawl.Entry::url).toList();
        boolean listingComplete = listing.complete();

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
            item.colors(), item.material(), item.description(), item.sourceCategories(), item.colorVariants(),
            item.oldPriceUah())).toList();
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
