package ua.fulla.catalogimport;

import static org.assertj.core.api.Assertions.assertThat;

import java.awt.Color;
import java.awt.Graphics2D;
import java.awt.image.BufferedImage;
import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.net.URI;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import javax.imageio.ImageIO;
import org.junit.jupiter.api.Test;

/** Finding a site's logo on its home page and choosing the picture to store (ADR-0015). No network. */
class SiteLogoTest {

    private static final URI HOME = URI.create("https://shop.example.com/");

    private static String page(String head) {
        return "<html><head>" + head + "</head><body></body></html>";
    }

    @Test
    void jsonLdOrganizationLogoComesFirst() {
        String html = page("""
            <link rel="apple-touch-icon" href="/apple.png">
            <meta property="og:image" content="https://shop.example.com/og.jpg">
            <script type="application/ld+json">
              {"@context":"https://schema.org","@graph":[
                {"@type":"WebSite","name":"Shop"},
                {"@type":"Organization","logo":{"@type":"ImageObject","url":"/img/logo.svg"}}]}
            </script>""");
        assertThat(SiteLogo.find(html, HOME)).isEqualTo("https://shop.example.com/img/logo.svg");
    }

    @Test
    void thenAppleTouchIconThenOgImageThenFavicon() {
        String all = """
            <link rel="icon" href="/favicon-32.png">
            <meta property="og:image" content="https://cdn.example.com/og.jpg">
            <link rel="apple-touch-icon" sizes="180x180" href="/apple.png">""";
        assertThat(SiteLogo.find(page(all), HOME)).isEqualTo("https://shop.example.com/apple.png");

        // A favicon without sizes may be large: it is tried before og:image (measured once opened);
        // one declared small comes after it.
        String noApple = """
            <link rel="shortcut icon" href="/favicon.png">
            <meta property="og:image" content="https://cdn.example.com/og.jpg">""";
        assertThat(SiteLogo.find(page(noApple), HOME)).isEqualTo("https://shop.example.com/favicon.png");
        String smallIcon = """
            <link rel="shortcut icon" sizes="32x32" href="/favicon-32.png">
            <meta property="og:image" content="https://cdn.example.com/og.jpg">""";
        assertThat(SiteLogo.find(page(smallIcon), HOME)).isEqualTo("https://cdn.example.com/og.jpg");

        assertThat(SiteLogo.find(page("<link rel=\"shortcut icon\" href=\"//cdn.example.com/f.ico\">"), HOME))
            .isEqualTo("https://cdn.example.com/f.ico");
        assertThat(SiteLogo.find(page(""), HOME)).isEqualTo("https://shop.example.com/favicon.ico");
    }

    @Test
    void onlyHttpsUrlsAreKept() {
        String html = page("""
            <script type="application/ld+json">{"@type":"Organization","logo":"http://shop.example.com/logo.png"}</script>
            <link rel="apple-touch-icon" href="data:image/png;base64,AAAA">
            <meta property="og:image" content="javascript:alert(1)">
            <link rel="icon" href="https://shop.example.com/icon.png">""");
        assertThat(SiteLogo.find(html, HOME)).isEqualTo("https://shop.example.com/icon.png");
    }

    @Test
    void brokenJsonLdDoesNotHideTheNextCandidate() {
        String html = page("""
            <script type="application/ld+json">{ broken </script>
            <link rel="apple-touch-icon-precomposed" href="/apple.png">""");
        assertThat(SiteLogo.find(html, HOME)).isEqualTo("https://shop.example.com/apple.png");
    }

    // ---------- the header first, then SVG, then icons ----------

    private static final String TEST_PAGE = """
        <html><head>
          <link rel="apple-touch-icon" sizes="180x180" href="/apple.png">
          <link rel="icon" sizes="32x32" href="/favicon-32.png">
          <meta property="og:image" content="https://shop.example.com/og.png">
        </head><body>
          <header class="site-header">
            <a href="/"><img src="/img/brand-mark.png" alt="Shop"></a>
            <div class="logo"><img src="/img/logo.svg" alt=""></div>
            <img class="header-logo" data-src="/img/logo@2x.png" src="data:image/gif;base64,R0lGOD">
          </header>
          <main><img class="product" src="/p/dress.jpg"></main>
        </body></html>""";

    @Test
    void headerLogoImagesComeFirstThenTheSvgThenTheIcons() {
        assertThat(SiteLogo.candidates(TEST_PAGE, HOME)).extracting(SiteLogo.Candidate::url).containsExactly(
            "https://shop.example.com/img/logo@2x.png",    // class="header-logo", lazy src
            "https://shop.example.com/img/brand-mark.png", // the image in the link to "/"
            "https://shop.example.com/img/logo.svg",       // the SVG logo of the header
            "https://shop.example.com/apple.png",
            "https://shop.example.com/og.png",
            "https://shop.example.com/favicon-32.png",
            "https://shop.example.com/favicon.ico");
        // the product photo of the page is never a candidate
        assertThat(SiteLogo.candidates(TEST_PAGE, HOME)).extracting(SiteLogo.Candidate::url)
            .doesNotContain("https://shop.example.com/p/dress.jpg");
    }

    @Test
    void theHeaderLogoImgIsStoredWithTheBackgroundItReadsOn() {
        Map<String, byte[]> site = new HashMap<>();
        site.put("https://shop.example.com/img/brand-mark.png", png(240, 80, Color.BLACK, true));
        List<String> opened = new ArrayList<>();
        SiteLogo.Logo logo = SiteLogo.download(SiteLogo.candidates(TEST_PAGE, HOME), loader(site, opened));

        assertThat(logo.imageUrl()).isEqualTo("https://shop.example.com/img/brand-mark.png");
        assertThat(logo.imageBytes()).isEqualTo(site.get("https://shop.example.com/img/brand-mark.png"));
        assertThat(logo.background()).as("a black logo on transparent reads on white").isEqualTo("light");
        // logo@2x.png (marked "logo") is tried first: gone (404) here
        assertThat(opened).containsExactly("https://shop.example.com/img/logo@2x.png",
            "https://shop.example.com/img/brand-mark.png");
    }

    @Test
    void anSvgIsKeptAsAUrlAndTheAppleTouchIconIsStored() {
        Map<String, byte[]> site = new HashMap<>();
        // brand-mark.png and logo@2x.png are gone (404 → null)
        site.put("https://shop.example.com/img/logo.svg",
            "<?xml version=\"1.0\"?><svg xmlns=\"http://www.w3.org/2000/svg\"/>".getBytes(StandardCharsets.UTF_8));
        site.put("https://shop.example.com/apple.png", png(180, 180, Color.WHITE, true));
        SiteLogo.Logo logo = SiteLogo.download(SiteLogo.candidates(TEST_PAGE, HOME), loader(site, new ArrayList<>()));

        assertThat(logo.svgUrl()).as("SVG is never stored (ADR-0007), its URL is kept")
            .isEqualTo("https://shop.example.com/img/logo.svg");
        assertThat(logo.imageUrl()).isEqualTo("https://shop.example.com/apple.png");
        assertThat(logo.background()).as("a white logo on transparent needs the dark background").isEqualTo("dark");
        assertThat(logo.url()).isEqualTo("https://shop.example.com/apple.png");
    }

    @Test
    void aSmallFaviconAJpegOgImageAndAnHtmlErrorPageAreNotLogos() {
        Map<String, byte[]> site = new HashMap<>();
        site.put("https://shop.example.com/img/brand-mark.png",
            "<!DOCTYPE html><html>404</html>".getBytes(StandardCharsets.UTF_8));
        site.put("https://shop.example.com/og.png", jpeg(1200, 630));
        site.put("https://shop.example.com/favicon-32.png", png(32, 32, Color.BLACK, false));
        SiteLogo.Logo logo = SiteLogo.download(SiteLogo.candidates(TEST_PAGE, HOME), loader(site, new ArrayList<>()));
        assertThat(logo).isEqualTo(SiteLogo.Logo.NONE);

        assertThat(SiteLogo.accepts(SiteLogo.Kind.ICON, png(190, 190, Color.BLACK, true))).isTrue();
        assertThat(SiteLogo.accepts(SiteLogo.Kind.OG_IMAGE, png(2043, 174, Color.BLACK, true))).as("a wide PNG").isTrue();
        assertThat(SiteLogo.accepts(SiteLogo.Kind.OG_IMAGE, png(600, 900, Color.BLACK, true))).as("tall").isFalse();
    }

    @Test
    void aLogoOnItsOwnColourGetsThatColour() {
        assertThat(SiteLogo.background(png(100, 100, new Color(0xFF, 0xCF, 0xD6), false))).isEqualTo("#ffcfd6");
        assertThat(SiteLogo.background(png(100, 100, Color.WHITE, false))).isEqualTo("light");
    }

    private static SiteLogo.Loader loader(Map<String, byte[]> site, List<String> opened) {
        return url -> {
            opened.add(url);
            return site.get(url);
        };
    }

    /** A logo: a filled square in the middle, on transparent or on the same colour. */
    private static byte[] png(int width, int height, Color color, boolean transparent) {
        BufferedImage image = new BufferedImage(width, height, BufferedImage.TYPE_INT_ARGB);
        Graphics2D g = image.createGraphics();
        if (!transparent) {
            g.setColor(color);
            g.fillRect(0, 0, width, height);
        }
        g.setColor(color);
        g.fillRect(width / 4, height / 4, width / 2, height / 2);
        g.dispose();
        return encode(image, "png");
    }

    private static byte[] jpeg(int width, int height) {
        BufferedImage image = new BufferedImage(width, height, BufferedImage.TYPE_INT_RGB);
        return encode(image, "jpg");
    }

    private static byte[] encode(BufferedImage image, String format) {
        try {
            ByteArrayOutputStream out = new ByteArrayOutputStream();
            ImageIO.write(image, format, out);
            return out.toByteArray();
        } catch (IOException e) {
            throw new IllegalStateException(e);
        }
    }
}
