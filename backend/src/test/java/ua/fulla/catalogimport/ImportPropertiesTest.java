package ua.fulla.catalogimport;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.assertj.core.api.Assertions.tuple;

import java.io.IOException;
import java.net.URI;
import java.time.Duration;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.ValueSource;
import org.springframework.boot.context.properties.bind.BindException;
import org.springframework.boot.context.properties.bind.Binder;
import org.springframework.boot.context.properties.source.ConfigurationPropertySources;
import org.springframework.boot.context.properties.source.MapConfigurationPropertySource;
import org.springframework.boot.env.YamlPropertySourceLoader;
import org.springframework.core.env.PropertySource;
import org.springframework.core.io.ClassPathResource;
import ua.fulla.catalogimport.ImportProperties.SourceType;

/**
 * {@code fulla.import.*}: the run interval (6 h by default, never below 10 min) and the list of
 * sources (any number; an invalid code or a non-https URL stops the start).
 */
class ImportPropertiesTest {

    /** Binds the properties the way Spring does for application-*.yml. */
    private static ImportProperties bind(Map<String, String> settings) {
        return new Binder(new MapConfigurationPropertySource(settings))
            .bindOrCreate("fulla.import", ImportProperties.class);
    }

    @Test
    void runIntervalIsReadFromTheSettings() {
        ImportProperties properties = bind(Map.of("fulla.import.min-run-interval", "1h"));

        assertThat(properties.minRunInterval()).isEqualTo(Duration.ofHours(1));
    }

    @Test
    void runIntervalIsSixHoursWhenNotSet() {
        ImportProperties properties = bind(Map.of("fulla.import.enabled", "true"));

        assertThat(properties.minRunInterval()).isEqualTo(Duration.ofHours(6));
    }

    @Test
    void runIntervalBelowTenMinutesIsRaisedToTenMinutes() {
        ImportProperties properties = bind(Map.of("fulla.import.min-run-interval", "5m"));

        assertThat(properties.minRunInterval()).isEqualTo(Duration.ofMinutes(10));
    }

    @Test
    void runIntervalOfExactlyTenMinutesIsKept() {
        ImportProperties properties = bind(Map.of("fulla.import.min-run-interval", "10m"));

        assertThat(properties.minRunInterval()).isEqualTo(Duration.ofMinutes(10));
    }

    // ---------- the cap per source (ADR-0014, addendum 2026-12-02) ----------

    @Test
    void capIs300InTheDevConfigAndWhenNotSet() {
        List<PropertySource<?>> yaml;
        try {
            yaml = new YamlPropertySourceLoader().load("dev", new ClassPathResource("application-dev.yml"));
        } catch (IOException e) {
            throw new IllegalStateException(e);
        }
        ImportProperties dev = new Binder(ConfigurationPropertySources.from(yaml))
            .bindOrCreate("fulla.import", ImportProperties.class);

        assertThat(dev.maxProductsPerSource()).isEqualTo(300);
        assertThat(bind(Map.of("fulla.import.enabled", "true")).maxProductsPerSource()).isEqualTo(300);
    }

    @Test
    void capZeroMeansNoCapAndIsKept() {
        assertThat(bind(Map.of("fulla.import.max-products-per-source", "0")).maxProductsPerSource()).isZero();
        assertThat(bind(Map.of("fulla.import.max-products-per-source", "50")).maxProductsPerSource()).isEqualTo(50);
    }

    @Test
    void vsisvoiHasNoCapInTheDevConfigAndTheOtherSourcesKeep300() {
        List<PropertySource<?>> yaml;
        try {
            yaml = new YamlPropertySourceLoader().load("dev", new ClassPathResource("application-dev.yml"));
        } catch (IOException e) {
            throw new IllegalStateException(e);
        }
        ImportProperties dev = new Binder(ConfigurationPropertySources.from(yaml))
            .bindOrCreate("fulla.import", ImportProperties.class);

        assertThat(dev.maxProductsPerSource("vsisvoi")).isZero();
        assertThat(dev.maxProductsPerSourceOverrides()).isEmpty();
        for (ImportProperties.Source source : dev.sources()) {
            if (!source.code().equals("vsisvoi")) {
                assertThat(dev.maxProductsPerSource(source.code())).as(source.code()).isEqualTo(300);
            }
        }
    }

    @Test
    void anOverrideIsTheCapOfItsSourceOnly() {
        ImportProperties properties = bind(Map.of(
            "fulla.import.max-products-per-source", "50",
            "fulla.import.max-products-per-source-overrides.vsisvoi", "0",
            "fulla.import.max-products-per-source-overrides.onebyone", "120"));

        assertThat(properties.maxProductsPerSource("vsisvoi")).isZero();
        assertThat(properties.maxProductsPerSource("onebyone")).isEqualTo(120);
        assertThat(properties.maxProductsPerSource("cher17")).isEqualTo(50);
        assertThat(bind(Map.of("fulla.import.enabled", "true")).maxProductsPerSource("vsisvoi")).isEqualTo(300);
    }

    // ---------- Всі. Свої: a fixed list of collections (ADR-0014, ADR-0020, addenda 2026-12-03) ----------

    private static Map<String, String> marketplace(String... more) {
        Map<String, String> settings = new HashMap<>(Map.of(
            "fulla.import.sources[0].code", "vsisvoi",
            "fulla.import.sources[0].url", "https://vsisvoi.ua",
            "fulla.import.sources[0].type", "vsisvoi-feed",
            "fulla.import.sources[0].collections[0]", "FROMUS",
            "fulla.import.sources[0].collections[1]", "TWICE"));
        for (int i = 0; i + 1 < more.length; i += 2) {
            settings.put(more[i], more[i + 1]);
        }
        return settings;
    }

    @Test
    void aSourceReadByItsCollectionsTakesNoCapAndFifteenPerCollectionByDefault() {
        ImportProperties properties = bind(marketplace("fulla.import.max-products-per-source", "50"));
        ImportProperties.Source source = properties.sources().getFirst();
        assertThat(source.collections()).containsExactly("FROMUS", "TWICE");
        assertThat(source.maxPerCollection()).isEqualTo(15);
        assertThat(source.byCollections()).isTrue();
        assertThat(properties.maxProductsPerSource("vsisvoi")).as("no source cap").isZero();
        assertThat(properties.maxProductsPerSource("cher17")).isEqualTo(50);
    }

    @Test
    void aCapForASourceReadByItsCollectionsStopsTheStart() {
        assertThatThrownBy(() -> bind(marketplace("fulla.import.max-products-per-source-overrides.vsisvoi", "300")))
            .isInstanceOf(BindException.class)
            .rootCause().hasMessageContaining("takes no source cap");
    }

    @Test
    void collectionsAreOnlyForTheFeedListedOnceAndWithinLimits() {
        Map<String, String> generic = new HashMap<>(source("gunia", "https://guniaproject.com.ua", "Gunia Project"));
        generic.put("fulla.import.sources[0].collections[0]", "Basic");
        assertThatThrownBy(() -> bind(generic)).rootCause().hasMessageContaining("only for type vsisvoi-feed");
        assertThatThrownBy(() -> bind(marketplace("fulla.import.sources[0].collections[2]", "twice")))
            .rootCause().hasMessageContaining("listed twice");
        assertThatThrownBy(() -> bind(marketplace("fulla.import.sources[0].max-per-collection", "0")))
            .rootCause().hasMessageContaining("max-per-collection");
        Map<String, String> perCollectionAlone = new HashMap<>(source("gunia", "https://guniaproject.com.ua", "Gunia"));
        perCollectionAlone.put("fulla.import.sources[0].max-per-collection", "15");
        assertThatThrownBy(() -> bind(perCollectionAlone)).rootCause().hasMessageContaining("needs a list of collections");
    }

    @Test
    void negativeOverrideStopsTheStart() {
        assertThatThrownBy(() -> bind(Map.of("fulla.import.max-products-per-source-overrides.vsisvoi", "-1")))
            .isInstanceOf(BindException.class)
            .rootCause().hasMessageContaining("max-products-per-source-overrides.vsisvoi");
    }

    @Test
    void negativeCapStopsTheStart() {
        assertThatThrownBy(() -> bind(Map.of("fulla.import.max-products-per-source", "-1")))
            .isInstanceOf(BindException.class)
            .rootCause().hasMessageContaining("max-products-per-source");
    }

    @Test
    void capThatIsNotANumberStopsTheStart() {
        assertThatThrownBy(() -> bind(Map.of("fulla.import.max-products-per-source", "many")))
            .isInstanceOf(BindException.class);
    }

    // ---------- sources ----------

    @Test
    void anyNumberOfSourcesIsReadInOrderAndGenericIsTheDefaultType() {
        Map<String, String> settings = new HashMap<>();
        for (int i = 0; i < 6; i++) {
            settings.put("fulla.import.sources[" + i + "].code", "brand-" + i);
            settings.put("fulla.import.sources[" + i + "].url", "https://brand" + i + ".com.ua/");
            settings.put("fulla.import.sources[" + i + "].brand-name", "Brand " + i);
        }

        ImportProperties properties = bind(settings);

        assertThat(properties.sources()).hasSize(6).allSatisfy(s -> assertThat(s.type()).isEqualTo(SourceType.GENERIC));
        assertThat(properties.sources().get(5).url()).as("origin without the slash").isEqualTo("https://brand5.com.ua");
        List<CatalogImporter> importers = CatalogImportConfig.importers(properties);
        assertThat(importers).extracting(CatalogImporter::code, CatalogImporter::baseUrl)
            .startsWith(tuple("brand-0", URI.create("https://brand0.com.ua")))
            .hasSize(6);
        assertThat(importers).allSatisfy(i -> assertThat(i).isInstanceOf(GenericSiteImporter.class));
    }

    @Test
    void defaultGenderIsWomenOrMenForASingleBrandSiteOnly() {
        Map<String, String> settings = new HashMap<>();
        settings.put("fulla.import.sources[0].code", "gepur");
        settings.put("fulla.import.sources[0].url", "https://gepur.com");
        settings.put("fulla.import.sources[0].brand-name", "Gepur");
        settings.put("fulla.import.sources[0].default-gender", "women");
        settings.put("fulla.import.sources[1].code", "mix");
        settings.put("fulla.import.sources[1].url", "https://mix.com.ua");
        settings.put("fulla.import.sources[1].brand-name", "Mix");
        assertThat(bind(settings).sources()).extracting(ImportProperties.Source::defaultGender)
            .containsExactly(ua.fulla.products.ProductGender.WOMEN, null);

        settings.put("fulla.import.sources[1].default-gender", "unisex");
        assertThatThrownBy(() -> bind(settings)).isInstanceOf(BindException.class);
        settings.remove("fulla.import.sources[1].default-gender");
        settings.put("fulla.import.sources[2].code", "vsisvoi");
        settings.put("fulla.import.sources[2].url", "https://vsisvoi.ua");
        settings.put("fulla.import.sources[2].type", "vsisvoi-feed");
        settings.put("fulla.import.sources[2].default-gender", "men");
        assertThatThrownBy(() -> bind(settings)).isInstanceOf(BindException.class);
    }

    @Test
    void noSourcesIsAnEmptyList() {
        assertThat(bind(Map.of("fulla.import.enabled", "true")).sources()).isEmpty();
    }

    @Test
    void devProfileKeepsTheThreeSourcesAndAddsTheSingleBrandSites() throws IOException {
        List<PropertySource<?>> yaml = new YamlPropertySourceLoader()
            .load("dev", new ClassPathResource("application-dev.yml"));
        ImportProperties properties = new Binder(ConfigurationPropertySources.from(yaml))
            .bindOrCreate("fulla.import", ImportProperties.class);

        assertThat(properties.sources())
            .extracting(s -> s.code(), s -> s.url(), s -> s.brandName(), s -> s.type(), s -> s.sitemapPath())
            .containsExactly(
                tuple("vsisvoi", "https://vsisvoi.ua", null, SourceType.VSISVOI_FEED, null),
                tuple("onebyone", "https://onebyone.ua", "One By One", SourceType.ONE_BY_ONE, null),
                tuple("cher17", "https://cher17.com", "CHER'17", SourceType.CHER17, null),
                tuple("gunia", "https://guniaproject.com.ua", "Gunia Project", SourceType.GENERIC, null),
                tuple("gepur", "https://gepur.com", "Gepur", SourceType.GENERIC, "/xml/sitemap_uk.xml"),
                tuple("andretan", "https://andretan.ua", "Andre Tan", SourceType.ANDRE_TAN, null),
                tuple("mamakazala", "https://mamakazala.com.ua", "Mamakazala", SourceType.GENERIC, null));
        List<CatalogImporter> importers = CatalogImportConfig.importers(properties);
        assertThat(importers).extracting(i -> i.getClass().getSimpleName()).containsExactly(
            "VsiSvoiFeedImporter", "JsonLdSitemapImporter", "JsonLdSitemapImporter", "GenericSiteImporter",
            "GenericSiteImporter", "JsonLdSitemapImporter", "GenericSiteImporter");
        assertThat(importers.get(0).marketplaceName()).isEqualTo("Всі. Свої");
        assertThat(properties.maxRequests()).as("max-requests-per-run").isEqualTo(300);
        assertThat(properties.maxRunDuration()).isEqualTo(Duration.ofMinutes(15));
        assertThat(properties.continueInterval()).isEqualTo(Duration.ofMinutes(10));
        assertThat(properties.minRunInterval()).isEqualTo(Duration.ofHours(1));
        assertThat(importers.subList(1, importers.size())).allSatisfy(i -> assertThat(i.marketplaceName()).isNull());
    }

    @Test
    void sitemapPathIsOptionalAndOnlyAPlainPath() {
        Map<String, String> settings = new HashMap<>(source("gepur", "https://gepur.com", "Gepur"));
        settings.put("fulla.import.sources[0].sitemap-path", "/xml/sitemap_uk.xml");

        assertThat(bind(settings).sources().getFirst().sitemapPath()).isEqualTo("/xml/sitemap_uk.xml");
        assertThat(bind(source("gunia", "https://guniaproject.com.ua", "Gunia Project")).sources().getFirst()
            .sitemapPath()).isNull();
    }

    @ParameterizedTest
    @ValueSource(strings = {"xml/sitemap.xml", "https://evil.com/sitemap.xml", "//evil.com/sitemap.xml",
        "/sitemap.xml?x=1", "/../sitemap.xml", "/sitemap xml", "/карта.xml"})
    void sitemapPathThatIsNotAPlainPathIsRejected(String path) {
        Map<String, String> settings = new HashMap<>(source("gepur", "https://gepur.com", "Gepur"));
        settings.put("fulla.import.sources[0].sitemap-path", path);

        assertThatThrownBy(() -> bind(settings))
            .isInstanceOf(BindException.class)
            .rootCause().hasMessageContaining("sitemap-path");
    }

    @Test
    void sitemapPathIsOnlyForGenericSources() {
        Map<String, String> settings = new HashMap<>(source("andretan", "https://andretan.ua", "Andre Tan"));
        settings.put("fulla.import.sources[0].type", "andre-tan");
        settings.put("fulla.import.sources[0].sitemap-path", "/sitemap.xml");

        assertThatThrownBy(() -> bind(settings))
            .isInstanceOf(BindException.class)
            .rootCause().hasMessageContaining("only for type generic");
    }

    @ParameterizedTest
    @ValueSource(strings = {"Gunia", "gunia_project", "gunia project", "ґунія", "", "a-very-long-code-of-thirty-one-c"})
    void invalidCodeIsRejected(String code) {
        assertThatThrownBy(() -> bind(source(code, "https://guniaproject.com.ua", "Gunia Project")))
            .isInstanceOf(BindException.class)
            .rootCause().hasMessageContaining("code");
    }

    @ParameterizedTest
    @ValueSource(strings = {"http://guniaproject.com.ua", "ftp://guniaproject.com.ua", "guniaproject.com.ua",
        "https://", "https://user@guniaproject.com.ua", "https://guniaproject.com.ua/uk",
        "https://guniaproject.com.ua?x=1", "javascript:alert(1)"})
    void urlThatIsNotAnHttpsOriginIsRejected(String url) {
        assertThatThrownBy(() -> bind(source("gunia", url, "Gunia Project")))
            .isInstanceOf(BindException.class)
            .rootCause().hasMessageContaining("https://");
    }

    @Test
    void singleBrandSourceNeedsABrandName() {
        assertThatThrownBy(() -> bind(Map.of(
                "fulla.import.sources[0].code", "gunia",
                "fulla.import.sources[0].url", "https://guniaproject.com.ua")))
            .isInstanceOf(BindException.class)
            .rootCause().hasMessageContaining("brand-name");
    }

    @Test
    void sameCodeTwiceIsRejected() {
        Map<String, String> settings = new HashMap<>(source("gunia", "https://guniaproject.com.ua", "Gunia Project"));
        settings.put("fulla.import.sources[1].code", "gunia");
        settings.put("fulla.import.sources[1].url", "https://other.com.ua");
        settings.put("fulla.import.sources[1].brand-name", "Other");

        assertThatThrownBy(() -> bind(settings))
            .isInstanceOf(BindException.class)
            .rootCause().hasMessageContaining("used twice");
    }

    private static Map<String, String> source(String code, String url, String brandName) {
        return Map.of(
            "fulla.import.sources[0].code", code,
            "fulla.import.sources[0].url", url,
            "fulla.import.sources[0].brand-name", brandName);
    }
}
