package ua.fulla.catalogimport;

import java.net.http.HttpClient;
import java.util.List;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.boot.context.properties.EnableConfigurationProperties;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.context.annotation.Profile;
import org.springframework.scheduling.annotation.EnableScheduling;

/**
 * The network part of the demo import: only with profile {@code dev} AND
 * {@code fulla.import.enabled=true} (ADR-0014). Tests, {@code ops} and {@code prod} never get
 * these beans. Scheduling is enabled here and nowhere else.
 */
@Configuration
@Profile("dev")
@ConditionalOnProperty(name = "fulla.import.enabled", havingValue = "true")
@EnableScheduling
@EnableConfigurationProperties(ImportProperties.class)
class CatalogImportConfig {

    @Bean
    CatalogImportJob catalogImportJob(ImportProperties properties, CatalogSyncService sync, PhotoCheck photoCheck) {
        List<CatalogImporter> importers = importers(properties);
        HttpClient client = HttpClient.newBuilder()
            .connectTimeout(PoliteFetcher.TIMEOUT)
            .followRedirects(HttpClient.Redirect.NEVER) // redirects are checked by PoliteFetcher
            .build();
        return new CatalogImportJob(importers, sync, properties, client, photoCheck::isImage);
    }

    /** One importer per entry of {@code fulla.import.sources}, in the configured order. */
    static List<CatalogImporter> importers(ImportProperties properties) {
        return properties.sources().stream().map(source -> importer(source, properties)).toList();
    }

    private static CatalogImporter importer(ImportProperties.Source source, ImportProperties properties) {
        return switch (source.type()) {
            case GENERIC -> GenericSiteImporter.demoSource(source.code(), source.uri(), source.brandName(),
                source.sitemapPath());
            case VSISVOI_FEED -> new VsiSvoiFeedImporter(source.code(), source.uri(), source.collections(),
                source.maxPerCollection());
            case ONE_BY_ONE -> new JsonLdSitemapImporter(source.code(), source.uri(), source.brandName(),
                JsonLdSitemapImporter.Site.ONE_BY_ONE);
            case CHER17 -> new JsonLdSitemapImporter(source.code(), source.uri(), source.brandName(),
                JsonLdSitemapImporter.Site.CHER17);
            case ANDRE_TAN -> new JsonLdSitemapImporter(source.code(), source.uri(), source.brandName(),
                JsonLdSitemapImporter.Site.ANDRE_TAN);
        };
    }
}
