package ua.fulla.catalogimport;

import java.io.IOException;
import java.io.InputStream;
import java.net.URI;
import java.util.HashSet;
import java.util.List;
import java.util.Set;
import java.util.LinkedHashMap;
import java.util.Locale;
import java.util.Map;
import java.util.regex.Matcher;
import java.util.regex.Pattern;
import org.jsoup.Jsoup;
import org.jsoup.nodes.Element;

/**
 * Всі. Свої (a marketplace of Ukrainian brands): the Google Merchant XML feed
 * {@code /facebook-feed.xml}, parsed by the generic {@link MerchantFeed}. Items of one product
 * share {@code g:item_group_id}, which is the card's {@code external_id}; the brand is
 * {@code g:brand} with the marketplace's own name as the fallback. Each {@code g:brand} value is a
 * collection of the marketplace (ADR-0020).
 *
 * <p>Every run reads the whole feed in one request, so every run is a complete pass. Without a list
 * of collections it keeps every clothing product (ADR-0014, addendum 2026-12-01). With the fixed
 * list of {@code fulla.import.sources[vsisvoi].collections} (addendum 2026-12-03) it keeps only the
 * cards of those collections, at most {@code max-per-collection} of each (the first ones of the
 * feed), and no source cap applies: the brand page always has those collections, whatever the
 * feed starts with. Cards of other collections are hidden by the complete pass. The request is
 * conditional ({@code If-None-Match} / {@code If-Modified-Since} from the last answer): a 304
 * means nothing changed, and the run stores and hides nothing.
 */
class VsiSvoiFeedImporter implements CatalogImporter {

    static final String CODE = "vsisvoi";
    static final String FEED_PATH = "/facebook-feed.xml";
    static final String FALLBACK_BRAND = "Всі. Свої";
    /** The feed is ~30 MB (decompressed; it arrives gzipped). */
    static final long FEED_MAX_BYTES = 120L * 1024 * 1024;

    private final String code;
    private final URI baseUrl;
    /** The collections to import, lower case; empty = every collection. */
    private final Set<String> collections;
    private final int maxPerCollection;

    VsiSvoiFeedImporter(URI baseUrl) {
        this(CODE, baseUrl);
    }

    /** @param code {@code catalog_sources.code} from {@code fulla.import.sources} ({@code vsisvoi}) */
    VsiSvoiFeedImporter(String code, URI baseUrl) {
        this(code, baseUrl, List.of(), null);
    }

    /**
     * @param collections      the fixed list of collections ({@code g:brand} values) to import;
     *                         empty = the whole catalogue
     * @param maxPerCollection the most cards per collection (with {@code collections} only)
     */
    VsiSvoiFeedImporter(String code, URI baseUrl, List<String> collections, Integer maxPerCollection) {
        this.code = code;
        this.baseUrl = baseUrl;
        Set<String> keys = new HashSet<>();
        for (String name : collections) {
            keys.add(collectionKey(name));
        }
        this.collections = Set.copyOf(keys);
        this.maxPerCollection = this.collections.isEmpty() || maxPerCollection == null
            ? Integer.MAX_VALUE : maxPerCollection;
    }

    @Override
    public String code() {
        return code;
    }

    @Override
    public URI baseUrl() {
        return baseUrl;
    }

    /** ADR-0020: «Всі. Свої» is one brand; its {@code g:brand} values are its collections. */
    @Override
    public String marketplaceName() {
        return FALLBACK_BRAND;
    }

    @Override
    public void crawl(PoliteFetcher fetcher, Crawl crawl) throws IOException {
        PoliteFetcher.Fetched<List<ImportedItem>> feed = fetcher.getConditional(
            baseUrl.resolve(FEED_PATH).toString(), FEED_MAX_BYTES, crawl.listingEtag(), crawl.listingLastModified(),
            body -> select(parse(body, Integer.MAX_VALUE)));
        if (feed == null) {
            throw new IOException("Feed is missing or disallowed by robots.txt");
        }
        if (feed.notModified()) {
            crawl.listingNotModified();
        } else {
            crawl.listingValidators(feed.etag(), feed.lastModified());
            for (ImportedItem item : feed.body()) {
                crawl.store(item, item.productUrl(), null);
            }
        }
        crawl.completePass();
    }

    /**
     * Only the listed collections' cards, the first {@code maxPerCollection} of each in feed order
     * (all cards without a list). Counted here, after the parse: a product the parser drops (no
     * price, no photo …) must not use up its collection's share, or the collection gets fewer.
     */
    List<ImportedItem> select(List<ImportedItem> items) {
        if (collections.isEmpty()) {
            return items;
        }
        java.util.Map<String, Integer> taken = new java.util.HashMap<>();
        List<ImportedItem> selected = new java.util.ArrayList<>();
        for (ImportedItem item : items) {
            String key = collectionKey(item.brandName());
            if (collections.contains(key) && taken.merge(key, 1, Integer::sum) <= maxPerCollection) {
                selected.add(item);
            }
        }
        return List.copyOf(selected);
    }

    private static String collectionKey(String name) {
        String clean = ImportText.clean(name);
        return clean == null ? "" : clean.toLowerCase(Locale.ROOT);
    }

    /** Every clothing product of the feed (at most {@code maxProducts}), no cap per collection. */
    static List<ImportedItem> parse(InputStream xml, int maxProducts) throws IOException {
        return parse(xml, maxProducts, Integer.MAX_VALUE);
    }

    /**
     * Reads products until {@code maxProducts} groups are collected: clothing only and at most
     * {@code maxPerCollection} per {@code g:brand} value (a collection, ADR-0020)
     * ({@link MerchantFeed}).
     */
    static List<ImportedItem> parse(InputStream xml, int maxProducts, int maxPerCollection) throws IOException {
        return MerchantFeed.parse(xml, maxProducts, maxPerCollection, false, VsiSvoiFeedImporter::brandName).items();
    }
    /** «Залишилось 3 шт» / «Залишився 1 шт.» in a size's {@code data-availability}. */
    private static final Pattern ITEMS_LEFT = Pattern.compile("(?iu)залиш\\p{L}*\\s+(\\d{1,4})\\s*шт");

    /**
     * The feed has no stock counts; the product page does: each size is a
     * {@code <label class="js-size-value" data-availability="Залишилось 3 шт"><div class="size">28</div>}.
     * Sizes «В наявності» (many) state no number and are left out of the map.
     */
    @Override
    public Map<String, Integer> stockFromPage(String html) {
        var labels = Jsoup.parse(html).select("label.js-size-value");
        if (labels.isEmpty()) {
            return null;
        }
        Map<String, Integer> left = new LinkedHashMap<>();
        for (Element label : labels) {
            Element text = label.selectFirst(".size");
            String size = ImportText.clean(text == null ? label.text() : text.text());
            Matcher count = ITEMS_LEFT.matcher(label.attr("data-availability"));
            if (size != null && count.find()) {
                left.put(size, Integer.parseInt(count.group(1)));
            }
        }
        return left;
    }

    @Override
    public boolean readsStockPages() {
        return true;
    }

    /**
     * {@code g:brand}, unless it is missing, of the wrong length (2–50) or just the product type
     * (e.g. «Капелюх» for «Жіночі капелюхи»): then the marketplace's own name (data-model.md §5.2).
     */
    static String brandName(String brand, String productType) {
        String name = ImportText.clean(brand);
        if (name == null || name.length() < 2 || name.length() > 50) {
            return FALLBACK_BRAND;
        }
        String type = ImportText.clean(productType);
        if (type != null && type.toLowerCase(Locale.ROOT).contains(name.toLowerCase(Locale.ROOT))) {
            return FALLBACK_BRAND;
        }
        return name;
    }
}
