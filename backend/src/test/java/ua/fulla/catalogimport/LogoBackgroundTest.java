package ua.fulla.catalogimport;

import static io.zonky.test.db.AutoConfigureEmbeddedDatabase.DatabaseProvider.ZONKY;
import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.assertj.core.api.Assertions.tuple;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.jayway.jsonpath.JsonPath;
import io.zonky.test.db.AutoConfigureEmbeddedDatabase;
import java.io.IOException;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.ValueSource;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.context.properties.bind.BindException;
import org.springframework.boot.context.properties.bind.Binder;
import org.springframework.boot.context.properties.source.ConfigurationPropertySources;
import org.springframework.boot.context.properties.source.MapConfigurationPropertySource;
import org.springframework.boot.env.YamlPropertySourceLoader;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.core.env.PropertySource;
import org.springframework.core.io.ClassPathResource;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.test.context.TestPropertySource;
import org.springframework.test.web.servlet.MockMvc;

/**
 * {@code logo-background} of {@code fulla.import.sources} (ADR-0015 + addendum 2026-11-30): the
 * white logo of Всі. Свої gets a dark tile, a logo on a solid colour (Gepur) that colour. Config → {@code catalog_sources.logo_background} →
 * {@code logoBackground} of {@code GET /api/brands}. With the dev flag {@code source-logos} on,
 * as in application-dev.yml, so the source logo is shown at all.
 */
@SpringBootTest
@AutoConfigureMockMvc
@AutoConfigureEmbeddedDatabase(provider = ZONKY)
@TestPropertySource(properties = "fulla.brands.source-logos=true")
class LogoBackgroundTest {

    @Autowired
    CatalogSyncService sync;

    @Autowired
    JdbcClient jdbc;

    @Autowired
    MockMvc mvc;

    @Test
    void devConfigGivesEachSourceItsLogoBackground() throws IOException {
        assertThat(devSources()).extracting(ImportProperties.Source::code, ImportProperties.Source::logoBackground)
            .contains(
                tuple("vsisvoi", "dark"),
                tuple("gepur", "#ffcfd6"),
                tuple("mamakazala", "#020106"),
                tuple("andretan", "dark"),
                tuple("onebyone", "light"),
                tuple("cher17", "light"),
                tuple("gunia", "light"));
    }

    @Test
    void aColourIsStoredInLowerCase() {
        assertThat(bind("#FFCFD6").logoBackground()).isEqualTo("#ffcfd6");
        assertThat(bind(" Dark ").logoBackground()).isEqualTo("dark");
        assertThat(bind("").logoBackground()).isEqualTo("light");
    }

    @ParameterizedTest
    @ValueSource(strings = {"grey", "#fff", "#ffcfd", "#ffcfd6a", "ffcfd6", "#gggggg", "rgb(1,2,3)",
        "#ffcfd6;color:red", "url(https://x.example/a.png)"})
    void anInvalidLogoBackgroundStopsTheStart(String value) {
        assertThatThrownBy(() -> bind(value))
            .isInstanceOf(BindException.class)
            .rootCause().hasMessageContaining("logo-background");
    }

    @Test
    void apiBrandsReturnsDarkForTheVsiSvoiSource() throws Exception {
        String configured = devSources().stream().filter(s -> s.code().equals("vsisvoi"))
            .findFirst().orElseThrow().logoBackground();
        // A code of its own: the test database is shared with other tests.
        String code = "vsisvoi-" + UUID.randomUUID().toString().substring(0, 8);
        String market = "Всі. Свої " + code;
        UUID sourceId = sync.registerSource(code, "https://vsisvoi.ua", market);
        sync.saveLogo(code, "https://vsisvoi.ua/logo-white.svg");
        sync.saveLogoBackground(code, configured);
        importedCard(sourceId, "SIL'");

        Map<String, Object> brand = brand(market);
        assertThat(brand).containsEntry("logoUrl", "https://vsisvoi.ua/logo-white.svg")
            .containsEntry("logoBackground", "dark");
    }

    /**
     * The fix of 2026-12-03: Всі. Свої had its og:image banner stored (a gradient PNG, corner
     * #92c7ff → a blue tile). The header SVG found on the next run replaces it: the tile shows the
     * SVG on the dark background the SVG's white colours need, not the banner on blue.
     */
    @Test
    void aHeaderSvgReplacesAStoredBannerAndItsBlueBackground() throws Exception {
        String code = "vsisvoi-" + UUID.randomUUID().toString().substring(0, 8);
        String market = "Всі. Свої " + code;
        UUID sourceId = sync.registerSource(code, "https://vsisvoi.ua", market);
        importedCard(sourceId, "SIL'");
        byte[] banner = opaquePng(0x92C7FF);
        sync.saveLogo(code, new SiteLogo.Logo("https://vsisvoi.ua/images/og.png", banner,
            SiteLogo.background(banner), null));
        assertThat(brand(market)).containsEntry("logoBackground", "#92c7ff");
        assertThat((String) brand(market).get("logoUrl")).startsWith("/api/images/");

        sync.saveLogo(code, new SiteLogo.Logo(null, null, "dark", "https://vsisvoi.ua/images/logo.svg"));

        assertThat(brand(market)).containsEntry("logoUrl", "https://vsisvoi.ua/images/logo.svg")
            .containsEntry("logoBackground", "dark");
        assertThat(jdbc.sql("SELECT logo_image_id IS NULL FROM catalog_sources WHERE code = :code")
            .param("code", code).query(Boolean.class).single()).as("the banner is no longer the logo").isTrue();
    }

    @Test
    void theMigrationPutsTheAlreadyImportedVsiSvoiOnItsHeaderSvg() throws Exception {
        // the source as the dev database had it: the banner stored, its corner colour as background
        sync.registerSource("vsisvoi", "https://vsisvoi.ua", "Всі. Свої");
        byte[] banner = opaquePng(0x92C7FF);
        sync.saveLogo("vsisvoi", new SiteLogo.Logo("https://vsisvoi.ua/images/fdaccd0b40e8aac82ce2f2815a74.png",
            banner, SiteLogo.background(banner), null));

        jdbc.sql(new String(new ClassPathResource("db/migration/V20261219_1300__vsisvoi_header_logo.sql")
            .getContentAsByteArray(), java.nio.charset.StandardCharsets.UTF_8)).update();

        assertThat(jdbc.sql("""
                SELECT logo_url, logo_image_id IS NULL AS no_image, logo_image_background
                FROM catalog_sources WHERE code = 'vsisvoi'
                """)
            .query((rs, n) -> List.of(rs.getString(1), rs.getBoolean(2), rs.getString(3))).single())
            .containsExactly("https://vsisvoi.ua/images/logo.svg", true, "dark");
    }

    @Test
    void apiBrandsReturnsTheColourForTheGepurSource() throws Exception {
        String configured = devSources().stream().filter(s -> s.code().equals("gepur"))
            .findFirst().orElseThrow().logoBackground();
        String code = "gepur-" + UUID.randomUUID().toString().substring(0, 8);
        String name = "Gepur " + code;
        UUID sourceId = sync.registerSource(code, "https://gepur.com");
        sync.saveLogo(code, "https://img.gepur.com/logo.png");
        sync.saveLogoBackground(code, configured);
        importedCard(sourceId, name);

        assertThat(brand(name)).containsEntry("logoUrl", "https://img.gepur.com/logo.png")
            .containsEntry("logoBackground", "#ffcfd6");
    }

    @Test
    void devConfigSetsGepursLogoByHandAndLeavesTheOthersToTheSearch() throws IOException {
        assertThat(devSources()).extracting(ImportProperties.Source::code, ImportProperties.Source::logoUrl)
            .contains(
                tuple("gepur", "https://img.gepur.com/logo.png"),
                tuple("onebyone", null),
                tuple("cher17", null));
    }

    @ParameterizedTest
    @ValueSource(strings = {"http://img.gepur.com/logo.png", "/logo.png", "img.gepur.com/logo.png",
        "javascript:alert(1)", "data:image/png;base64,AAAA", "https://user@img.gepur.com/logo.png", "https://"})
    void anInvalidLogoUrlStopsTheStart(String value) {
        assertThatThrownBy(() -> bindLogoUrl(value))
            .isInstanceOf(BindException.class)
            .rootCause().hasMessageContaining("logo-url");
    }

    /**
     * logo-url (Gepur, 2026-12-04): saved on every start as a URL, replacing a picture stored by an
     * earlier run, so the brand already imported gets it without a new import; the tile background
     * is the configured colour.
     */
    @Test
    void aConfiguredLogoUrlReplacesTheStoredLogoAndKeepsTheConfiguredBackground() throws Exception {
        ImportProperties.Source gepur = devSources().stream().filter(s -> s.code().equals("gepur"))
            .findFirst().orElseThrow();
        String code = "gepur-" + UUID.randomUUID().toString().substring(0, 8);
        String name = "Gepur " + code;
        UUID sourceId = sync.registerSource(code, "https://gepur.com");
        importedCard(sourceId, name);
        sync.saveLogoBackground(code, gepur.logoBackground());
        byte[] heart = opaquePng(0xF3D3CF);
        sync.saveLogo(code, new SiteLogo.Logo("https://gepur.com/icon.png", heart, SiteLogo.background(heart), null));
        assertThat((String) brand(name).get("logoUrl")).startsWith("/api/images/");

        sync.saveConfiguredLogo(code, gepur.logoUrl());

        assertThat(brand(name)).containsEntry("logoUrl", "https://img.gepur.com/logo.png")
            .containsEntry("logoBackground", "#ffcfd6");
        assertThat(bindLogoUrl("  https://img.gepur.com/logo.png ").logoUrl()).isEqualTo("https://img.gepur.com/logo.png");
        assertThat(bindLogoUrl(" ").logoUrl()).isNull();
    }

    @Test
    void theDatabaseRefusesAnythingButLightDarkOrAColour() {
        String code = "t-" + UUID.randomUUID().toString().substring(0, 8);
        sync.registerSource(code, "https://" + code + ".example.com");
        assertThatThrownBy(() -> sync.saveLogoBackground(code, "#FFCFD6"))
            .isInstanceOf(org.springframework.dao.DataIntegrityViolationException.class);
        assertThatThrownBy(() -> sync.saveLogoBackground(code, "red"))
            .isInstanceOf(org.springframework.dao.DataIntegrityViolationException.class);
    }

    @Test
    void aSourceWithoutTheSettingIsLight() throws Exception {
        String code = "t-" + UUID.randomUUID().toString().substring(0, 8);
        String name = "Solo " + code;
        UUID sourceId = sync.registerSource(code, "https://" + code + ".example.com");
        sync.saveLogo(code, "https://" + code + ".example.com/logo.png");
        importedCard(sourceId, name);

        assertThat(brand(name)).containsEntry("logoBackground", "light");

        // The setting follows the config on every start: dark, then back to light.
        sync.saveLogoBackground(code, "dark");
        assertThat(brand(name)).containsEntry("logoBackground", "dark");
        sync.saveLogoBackground(code, "light");
        assertThat(brand(name)).containsEntry("logoBackground", "light");
    }

    // ---------- helpers ----------

    /** One source with this {@code logo-background}, bound the way Spring does at start. */
    private static ImportProperties.Source bind(String logoBackground) {
        return new Binder(new MapConfigurationPropertySource(Map.of(
                "fulla.import.sources[0].code", "gunia",
                "fulla.import.sources[0].url", "https://guniaproject.com.ua",
                "fulla.import.sources[0].brand-name", "Gunia Project",
                "fulla.import.sources[0].logo-background", logoBackground)))
            .bindOrCreate("fulla.import", ImportProperties.class).sources().get(0);
    }

    /** One source with this {@code logo-url}, bound the way Spring does at start. */
    private static ImportProperties.Source bindLogoUrl(String logoUrl) {
        return new Binder(new MapConfigurationPropertySource(Map.of(
                "fulla.import.sources[0].code", "gepur",
                "fulla.import.sources[0].url", "https://gepur.com",
                "fulla.import.sources[0].brand-name", "Gepur",
                "fulla.import.sources[0].logo-url", logoUrl)))
            .bindOrCreate("fulla.import", ImportProperties.class).sources().get(0);
    }

    private static List<ImportProperties.Source> devSources() throws IOException {
        List<PropertySource<?>> yaml = new YamlPropertySourceLoader()
            .load("dev", new ClassPathResource("application-dev.yml"));
        return new Binder(ConfigurationPropertySources.from(yaml))
            .bindOrCreate("fulla.import", ImportProperties.class).sources();
    }

    private Map<String, Object> brand(String name) throws Exception {
        String json = mvc.perform(get("/api/brands")).andExpect(status().isOk())
            .andReturn().getResponse().getContentAsString();
        List<Map<String, Object>> found = JsonPath.read(json, "$[?(@.name == '" + name + "')]");
        assertThat(found).as("brand %s in /api/brands", name).hasSize(1);
        return found.get(0);
    }

    /** A picture of one colour, with no transparency (like a banner). */
    private static byte[] opaquePng(int rgb) throws IOException {
        java.awt.image.BufferedImage image = new java.awt.image.BufferedImage(120, 63,
            java.awt.image.BufferedImage.TYPE_INT_RGB);
        java.awt.Graphics2D g = image.createGraphics();
        g.setColor(new java.awt.Color(rgb));
        g.fillRect(0, 0, 120, 63);
        g.dispose();
        java.io.ByteArrayOutputStream out = new java.io.ByteArrayOutputStream();
        javax.imageio.ImageIO.write(image, "png", out);
        return out.toByteArray();
    }

    private void importedCard(UUID sourceId, String brandName) {
        UUID sourceBrand = jdbc.sql("""
                INSERT INTO source_brands (source_id, name) VALUES (:s, :name)
                ON CONFLICT (source_id, name) DO UPDATE SET name = EXCLUDED.name RETURNING id
                """)
            .param("s", sourceId).param("name", brandName).query(UUID.class).single();
        jdbc.sql("""
                INSERT INTO products (name, price_uah, photo_url, product_url, status, published_at,
                                      source_id, source_brand_id, external_id, last_synced_at)
                VALUES ('Сукня', 1000, 'https://cdn.example.com/a.jpg', 'https://shop.example.com/a',
                        'published', now(), :s, :b, :e, now())
                """)
            .param("s", sourceId).param("b", sourceBrand).param("e", UUID.randomUUID().toString())
            .update();
    }
}
