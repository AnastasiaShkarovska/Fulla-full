package ua.fulla.catalogimport;

import java.awt.image.BufferedImage;
import java.io.ByteArrayInputStream;
import java.io.IOException;
import java.net.URI;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Locale;
import java.util.Set;
import java.util.regex.Matcher;
import java.util.regex.Pattern;
import javax.imageio.ImageIO;
import org.jsoup.Jsoup;
import org.jsoup.nodes.Document;
import org.jsoup.nodes.Element;
import org.jsoup.select.Elements;
import tools.jackson.core.JacksonException;
import tools.jackson.core.json.JsonReadFeature;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.json.JsonMapper;
import ua.fulla.images.ImageService;

/**
 * The logo of a brand's or a source's site, from its home page (ADR-0014, ADR-0015, ADR-0017).
 * Candidates, best first:
 * <ol>
 *   <li>a logo {@code <img>} in the header (class, id, alt or file name with "logo", or an image
 *       in the link to the home page);</li>
 *   <li>an SVG logo in the header (an {@code <img>} of an {@code .svg} file; an inline
 *       {@code <svg>} has no URL and is skipped);</li>
 *   <li>JSON-LD {@code Organization.logo};</li>
 *   <li>{@code apple-touch-icon}, then a favicon of ≥ 128 px (declared so, or without
 *       {@code sizes} and measured once opened);</li>
 *   <li>{@code og:image} — only a PNG/WEBP that is square or wide (a JPEG there is a photo);</li>
 *   <li>a favicon declared smaller and {@code /favicon.ico}, if the picture is ≥ 128 px.</li>
 * </ol>
 * {@link #download} opens them in this order and keeps the first one that passes its rules. A
 * PNG/JPEG/WEBP is stored in {@code images} (ADR-0007) and served from {@code /api/images/…}. An
 * SVG is never stored (ADR-0007): a real SVG from the header or JSON-LD is kept as a URL and ends
 * the search, so a lower candidate (an {@code og:image} banner, a favicon) never replaces the
 * site's own logo (vsisvoi.ua: a white {@code /images/logo.svg} in the header, a 1200×628
 * gradient banner as og:image). Only absolute {@code https://} URLs are opened, through the import's polite fetcher
 * (robots.txt, public addresses only, ≤ 5 MB).
 */
final class SiteLogo {

    /** The home page is read with the same cap as a product page. */
    static final long HOME_MAX_BYTES = JsonLdSitemapImporter.PAGE_MAX_BYTES;

    /** At most this many pictures are opened per search (each one is a polite request). */
    static final int MAX_DOWNLOADS = 6;

    /** A favicon is a logo only from this size (both sides, px). */
    static final int MIN_ICON_PX = 128;

    /** Smaller pictures are spacers or tracking pixels. */
    static final int MIN_LOGO_PX = 16;

    private static final JsonMapper LENIENT_JSON = JsonMapper.builder()
        .enable(JsonReadFeature.ALLOW_UNESCAPED_CONTROL_CHARS)
        .enable(JsonReadFeature.ALLOW_TRAILING_COMMA)
        .build();

    /** Organization and the schema.org subtypes shops use for themselves. */
    private static final Set<String> ORGANIZATION_TYPES = Set.of(
        "Organization", "Corporation", "Brand", "Store", "OnlineStore", "ClothingStore", "LocalBusiness");

    private static final String HEADER = "header, [role=banner], [class~=(?i)header], [id~=(?i)header]";
    private static final String LOGO_IMAGES = "img[class~=(?i)logo], img[id~=(?i)logo], img[alt~=(?i)logo], "
        + "img[src~=(?i)logo], [class~=(?i)logo] img, [id~=(?i)logo] img";
    /** The home page link: "/", or a language root ("/uk/", "/en"). */
    private static final Pattern HOME_PATH = Pattern.compile("/?((uk|ua|ru|en)/?)?");
    private static final Pattern SIZES = Pattern.compile("(\\d+)x(\\d+)", Pattern.CASE_INSENSITIVE);

    /** Where a candidate was found: decides the rules its picture must pass. */
    enum Kind { HEADER_IMG, HEADER_SVG, JSON_LD, TOUCH_ICON, BIG_ICON, OG_IMAGE, ICON }

    record Candidate(String url, Kind kind) {}

    /**
     * What the search found: {@code imageBytes} (PNG/JPEG/WEBP) with the URL it came from, or an
     * SVG logo's URL ({@code svgUrl}, kept as a URL only); {@code background} is what the logo
     * reads on ('light', 'dark', '#rrggbb'; null when it can't be told). All null: nothing usable.
     */
    record Logo(String imageUrl, byte[] imageBytes, String background, String svgUrl) {

        static final Logo NONE = new Logo(null, null, null, null);

        /** The URL kept in {@code logo_url}: the stored picture's source, else the SVG. */
        String url() {
            return imageUrl != null ? imageUrl : svgUrl;
        }
    }

    /** Opens one picture URL; null when it is gone or disallowed. */
    @FunctionalInterface
    interface Loader {
        byte[] load(String url) throws IOException;
    }

    private SiteLogo() {}

    /**
     * One polite request for the home page, then the candidates in order through {@code loader}.
     * {@link Logo#NONE} when the page is disallowed or missing. A 403/429 or bot challenge on the
     * home page stops the source (thrown); on a picture it only ends the search.
     */
    static Logo fetch(PoliteFetcher fetcher, URI baseUrl, Loader loader) throws IOException {
        URI home = baseUrl.resolve("/");
        String html = fetcher.getText(home.toString(), HOME_MAX_BYTES);
        return html == null ? Logo.NONE : download(candidates(html, home), loader);
    }

    /** A loader on the import's fetcher: its host rules, robots.txt, pauses and caps. */
    static Loader loaderOf(PoliteFetcher fetcher) {
        return url -> fetcher.getStream(url, ImageService.MAX_BYTES, body -> body.readAllBytes());
    }

    /** The first candidate's URL (no download); null when none is https. */
    static String find(String html, URI pageUrl) {
        List<Candidate> candidates = candidates(html, pageUrl);
        return candidates.isEmpty() ? null : candidates.getFirst().url();
    }

    /** Every https candidate of the page, best first, each URL once. */
    static List<Candidate> candidates(String html, URI pageUrl) {
        Document doc = Jsoup.parse(html, pageUrl.toString());
        List<Candidate> found = new ArrayList<>();
        Set<String> seen = new LinkedHashSet<>();

        List<String> headerImages = headerLogoImages(doc, pageUrl);
        for (String url : headerImages) {
            if (!isSvgUrl(url)) {
                add(found, seen, url, Kind.HEADER_IMG, pageUrl);
            }
        }
        for (String url : headerImages) {
            if (isSvgUrl(url)) {
                add(found, seen, url, Kind.HEADER_SVG, pageUrl);
            }
        }
        add(found, seen, jsonLdLogo(doc), Kind.JSON_LD, pageUrl);
        add(found, seen, largest(doc.select("link[rel~=(?i)^apple-touch-icon(-precomposed)?$][href]")),
            Kind.TOUCH_ICON, pageUrl);
        Elements icons = doc.select("link[rel~=(?i)(^|\\s)icon(\\s|$)][href]");
        // A favicon declared at ≥ 128 px, or not declared at all (its size is checked once opened).
        for (Element icon : icons) {
            int declared = declaredSize(icon);
            if (declared == 0 || declared >= MIN_ICON_PX) {
                add(found, seen, icon.attr("href"), Kind.BIG_ICON, pageUrl);
            }
        }
        add(found, seen, attr(doc.selectFirst("meta[property=og:image:secure_url][content]"), "content"),
            Kind.OG_IMAGE, pageUrl);
        add(found, seen, attr(doc.selectFirst("meta[property=og:image][content]"), "content"), Kind.OG_IMAGE, pageUrl);
        for (Element icon : icons) {
            add(found, seen, icon.attr("href"), Kind.ICON, pageUrl);
        }
        add(found, seen, "/favicon.ico", Kind.ICON, pageUrl);
        return found;
    }

    /**
     * Opens the candidates in order (at most {@link #MAX_DOWNLOADS}) and returns the first that
     * passes its rules: a picture, or a real SVG from the header or JSON-LD (as {@code svgUrl}).
     * The candidates are best first, so the first hit is the logo.
     */
    static Logo download(List<Candidate> candidates, Loader loader) {
        int downloads = 0;
        for (Candidate candidate : candidates) {
            if (downloads >= MAX_DOWNLOADS) {
                break;
            }
            downloads++;
            byte[] bytes;
            try {
                bytes = loader.load(candidate.url());
            } catch (SourceStoppedException e) {
                break; // a 403/429 on a picture: no more requests to that site in this search
            } catch (IOException | RuntimeException e) {
                continue; // unsafe URL, too big, wrong content type, timeout …
            }
            if (bytes == null || bytes.length == 0) {
                continue;
            }
            if (accepts(candidate.kind(), bytes)) {
                return new Logo(candidate.url(), bytes, background(bytes), null);
            }
            if (canBeSvgLogo(candidate.kind()) && isSvg(bytes)) {
                return new Logo(null, null, svgBackground(bytes), candidate.url());
            }
        }
        return Logo.NONE;
    }

    /** Whether the picture may be stored as this kind's logo. */
    static boolean accepts(Kind kind, byte[] bytes) {
        String type = ImageService.contentTypeOf(bytes).orElse(null);
        if (type == null || bytes.length > ImageService.MAX_BYTES) {
            return false;
        }
        int[] size = size(bytes);
        if (size != null && Math.min(size[0], size[1]) < MIN_LOGO_PX) {
            return false;
        }
        return switch (kind) {
            case HEADER_IMG, HEADER_SVG, JSON_LD, TOUCH_ICON -> true;
            case BIG_ICON, ICON -> size != null && Math.min(size[0], size[1]) >= MIN_ICON_PX;
            // A product photo or a banner is a JPEG; a logo shared as og:image is a square or wide PNG/WEBP.
            case OG_IMAGE -> !"image/jpeg".equals(type) && size != null && size[0] >= size[1];
        };
    }

    private static boolean canBeSvgLogo(Kind kind) {
        return kind == Kind.HEADER_IMG || kind == Kind.HEADER_SVG || kind == Kind.JSON_LD;
    }

    /** An SVG document: {@code <svg} in its first kilobyte (after an XML prolog or a comment). */
    static boolean isSvg(byte[] bytes) {
        String head = new String(bytes, 0, Math.min(bytes.length, 1024), StandardCharsets.UTF_8)
            .toLowerCase(Locale.ROOT);
        return head.contains("<svg");
    }

    /**
     * The background the picture reads on. Transparent corners: 'dark' for a light logo (mean
     * luminance of its visible pixels > 0.75), else 'light'. Opaque corners: the picture's own
     * colour '#rrggbb' (white → 'light'), so the whole logo area is one colour. Null when the
     * picture can't be decoded here (WEBP).
     */
    static String background(byte[] bytes) {
        BufferedImage image = decode(bytes);
        if (image == null) {
            return null;
        }
        int w = image.getWidth();
        int h = image.getHeight();
        int[] corners = {image.getRGB(0, 0), image.getRGB(w - 1, 0), image.getRGB(0, h - 1), image.getRGB(w - 1, h - 1)};
        boolean transparent = true;
        for (int corner : corners) {
            transparent &= (corner >>> 24) < 16;
        }
        if (!transparent) {
            int rgb = corners[0] & 0xFFFFFF;
            int r = rgb >> 16 & 0xFF;
            int g = rgb >> 8 & 0xFF;
            int b = rgb & 0xFF;
            return r >= 245 && g >= 245 && b >= 245 ? "light" : String.format(Locale.ROOT, "#%06x", rgb);
        }
        double sum = 0;
        int count = 0;
        int step = Math.max(1, Math.max(w, h) / 128);
        for (int y = 0; y < h; y += step) {
            for (int x = 0; x < w; x += step) {
                int argb = image.getRGB(x, y);
                if ((argb >>> 24) >= 128) {
                    sum += luminance(argb);
                    count++;
                }
            }
        }
        return count > 0 && sum / count > 0.75 ? "dark" : "light";
    }

    private static final Pattern SVG_PAINT = Pattern.compile(
        "(?:\\b(?:fill|stroke)\\s*=\\s*[\"']|\\b(?:fill|stroke)\\s*:\\s*)([^\"';>]+)", Pattern.CASE_INSENSITIVE);
    private static final Pattern HEX = Pattern.compile("#([0-9a-f]{3}|[0-9a-f]{6})", Pattern.CASE_INSENSITIVE);
    private static final Pattern RGB = Pattern.compile(
        "rgba?\\(\\s*(\\d{1,3})\\s*,\\s*(\\d{1,3})\\s*,\\s*(\\d{1,3})", Pattern.CASE_INSENSITIVE);

    /**
     * The background an SVG logo reads on (shown on a transparent tile, ADR-0015): 'dark' when every
     * colour it paints with ({@code fill}/{@code stroke}, attributes or styles) is light (luminance
     * > 0.75, e.g. white), else 'light'. {@code none}, gradients and unknown names are skipped;
     * {@code currentColor} and no colour at all are black in an {@code <img>}.
     */
    static String svgBackground(byte[] bytes) {
        String svg = new String(bytes, StandardCharsets.UTF_8);
        Matcher m = SVG_PAINT.matcher(svg);
        boolean painted = false;
        while (m.find()) {
            String value = m.group(1).strip().toLowerCase(Locale.ROOT);
            Integer rgb = colour(value);
            if (rgb == null) {
                continue;
            }
            painted = true;
            if (luminance(rgb) <= 0.75) {
                return "light";
            }
        }
        return painted ? "dark" : "light";
    }

    /** A paint value as 0xRRGGBB; null for none, transparent, url(…) and names other than white/black. */
    private static Integer colour(String value) {
        if (value.equals("white")) {
            return 0xFFFFFF;
        }
        if (value.equals("black") || value.equals("currentcolor")) {
            return 0;
        }
        Matcher hex = HEX.matcher(value);
        if (hex.matches()) {
            String h = hex.group(1);
            if (h.length() == 3) {
                h = "" + h.charAt(0) + h.charAt(0) + h.charAt(1) + h.charAt(1) + h.charAt(2) + h.charAt(2);
            }
            return Integer.parseInt(h, 16);
        }
        Matcher rgb = RGB.matcher(value);
        if (rgb.lookingAt()) {
            return Math.min(255, Integer.parseInt(rgb.group(1))) << 16
                | Math.min(255, Integer.parseInt(rgb.group(2))) << 8
                | Math.min(255, Integer.parseInt(rgb.group(3)));
        }
        return null;
    }

    private static double luminance(int argb) {
        return (0.2126 * (argb >> 16 & 0xFF) + 0.7152 * (argb >> 8 & 0xFF) + 0.0722 * (argb & 0xFF)) / 255;
    }

    /** {width, height} in px, or null when unknown: PNG/JPEG decoded by the JDK, WEBP from its header. */
    static int[] size(byte[] bytes) {
        BufferedImage image = decode(bytes);
        if (image != null) {
            return new int[] {image.getWidth(), image.getHeight()};
        }
        return webpSize(bytes);
    }

    private static BufferedImage decode(byte[] bytes) {
        try {
            return ImageIO.read(new ByteArrayInputStream(bytes));
        } catch (IOException | RuntimeException e) {
            return null;
        }
    }

    /** The canvas of a WEBP: VP8X, VP8L (lossless) or VP8 (lossy) chunk. */
    private static int[] webpSize(byte[] b) {
        if (b.length < 30 || !"WEBP".equals(new String(b, 8, 4, StandardCharsets.US_ASCII))) {
            return null;
        }
        String chunk = new String(b, 12, 4, StandardCharsets.US_ASCII);
        return switch (chunk) {
            case "VP8X" -> new int[] {1 + u24(b, 24), 1 + u24(b, 27)};
            case "VP8L" -> {
                int bits = (b[21] & 0xFF) | (b[22] & 0xFF) << 8 | (b[23] & 0xFF) << 16 | (b[24] & 0xFF) << 24;
                yield new int[] {1 + (bits & 0x3FFF), 1 + (bits >> 14 & 0x3FFF)};
            }
            case "VP8 " -> new int[] {((b[26] & 0xFF) | (b[27] & 0xFF) << 8) & 0x3FFF,
                ((b[28] & 0xFF) | (b[29] & 0xFF) << 8) & 0x3FFF};
            default -> null;
        };
    }

    private static int u24(byte[] b, int at) {
        return (b[at] & 0xFF) | (b[at + 1] & 0xFF) << 8 | (b[at + 2] & 0xFF) << 16;
    }

    /** Logo images of the header; without a header element, logo-marked images of the whole page. */
    private static List<String> headerLogoImages(Document doc, URI pageUrl) {
        Elements headers = doc.select(HEADER);
        List<Element> images = new ArrayList<>();
        if (headers.isEmpty()) {
            images.addAll(doc.select(LOGO_IMAGES));
        } else {
            images.addAll(headers.select(LOGO_IMAGES));
            for (Element link : headers.select("a[href]")) {
                if (isHomeLink(link, pageUrl)) {
                    images.addAll(link.select("img"));
                }
            }
        }
        List<String> urls = new ArrayList<>();
        for (Element img : images) {
            String src = imageSource(img);
            if (src != null) {
                urls.add(src);
            }
        }
        return urls;
    }

    private static boolean isHomeLink(Element link, URI pageUrl) {
        String href = link.attr("href").strip();
        if (href.isEmpty() || href.startsWith("#") || href.toLowerCase(Locale.ROOT).startsWith("javascript:")) {
            return false;
        }
        URI uri = ImportText.parse(href);
        if (uri == null) {
            return false;
        }
        URI resolved = pageUrl.resolve(uri);
        String path = resolved.getPath() == null ? "" : resolved.getPath();
        return pageUrl.getHost() != null && pageUrl.getHost().equalsIgnoreCase(resolved.getHost())
            && resolved.getQuery() == null && HOME_PATH.matcher(path).matches();
    }

    /** {@code src}, or the lazy-loading attribute when {@code src} is empty or a data: placeholder. */
    private static String imageSource(Element img) {
        for (String name : new String[] {"src", "data-src", "data-lazy-src", "data-original"}) {
            String value = img.attr(name).strip();
            if (!value.isEmpty() && !value.toLowerCase(Locale.ROOT).startsWith("data:")) {
                return value;
            }
        }
        return null;
    }

    private static boolean isSvgUrl(String url) {
        String path = url.toLowerCase(Locale.ROOT);
        int cut = path.indexOf('?');
        return (cut >= 0 ? path.substring(0, cut) : path).endsWith(".svg");
    }

    /** The {@code href} of the link with the largest {@code sizes}; the first one when none says. */
    private static String largest(Elements links) {
        Element best = null;
        int bestSize = -1;
        for (Element link : links) {
            int size = declaredSize(link);
            if (size > bestSize) {
                best = link;
                bestSize = size;
            }
        }
        return best == null ? null : best.attr("href");
    }

    /** The largest side declared in {@code sizes} ("180x180", "32x32 64x64"); 0 when none. */
    private static int declaredSize(Element link) {
        int max = 0;
        Matcher m = SIZES.matcher(link.attr("sizes"));
        while (m.find()) {
            max = Math.max(max, Math.min(Integer.parseInt(m.group(1)), Integer.parseInt(m.group(2))));
        }
        return max;
    }

    private static void add(List<Candidate> found, Set<String> seen, String candidate, Kind kind, URI pageUrl) {
        String url = absoluteHttps(candidate, pageUrl);
        if (url != null && seen.add(url)) {
            found.add(new Candidate(url, kind));
        }
    }

    private static String jsonLdLogo(Document doc) {
        for (Element script : doc.select("script[type=application/ld+json]")) {
            try {
                String logo = logoOf(LENIENT_JSON.readTree(script.data()));
                if (logo != null) {
                    return logo;
                }
            } catch (JacksonException e) {
                // a broken block of another type must not hide the Organization block
            }
        }
        return null;
    }

    /** {@code logo} of the first Organization-like node: a string, an ImageObject or an array. */
    private static String logoOf(JsonNode node) {
        if (node == null) {
            return null;
        }
        if (node.isArray()) {
            for (JsonNode child : node) {
                String logo = logoOf(child);
                if (logo != null) {
                    return logo;
                }
            }
            return null;
        }
        if (!node.isObject()) {
            return null;
        }
        if (isOrganization(node.get("@type"))) {
            String logo = imageUrl(node.get("logo"));
            if (logo != null) {
                return logo;
            }
        }
        String nested = logoOf(node.get("publisher"));
        return nested != null ? nested : logoOf(node.get("@graph"));
    }

    private static boolean isOrganization(JsonNode type) {
        if (type == null) {
            return false;
        }
        if (type.isArray()) {
            for (JsonNode one : type) {
                if (isOrganization(one)) {
                    return true;
                }
            }
            return false;
        }
        return type.isString() && ORGANIZATION_TYPES.contains(type.asString());
    }

    private static String imageUrl(JsonNode image) {
        if (image == null) {
            return null;
        }
        if (image.isArray()) {
            return image.isEmpty() ? null : imageUrl(image.get(0));
        }
        if (image.isObject()) {
            String url = imageUrl(image.get("url"));
            return url != null ? url : imageUrl(image.get("contentUrl"));
        }
        return image.isString() ? image.asString() : null;
    }

    private static String attr(Element element, String name) {
        return element == null ? null : element.attr(name);
    }

    /** Resolved against the page; only {@code https://} with a host; no {@code data:} or others. */
    static String absoluteHttps(String candidate, URI pageUrl) {
        String cleaned = ImportText.clean(candidate);
        if (cleaned == null || cleaned.isEmpty()) {
            return null;
        }
        URI uri = ImportText.parse(cleaned.startsWith("//") ? "https:" + cleaned : cleaned);
        if (uri == null) {
            return null;
        }
        String url = pageUrl.resolve(uri).toString();
        return ImportText.isHttps(url) && url.toLowerCase(Locale.ROOT).startsWith("https://")
            && url.length() <= 2048 ? url : null;
    }
}
