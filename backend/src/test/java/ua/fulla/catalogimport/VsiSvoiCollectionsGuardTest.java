package ua.fulla.catalogimport;

import static io.zonky.test.db.AutoConfigureEmbeddedDatabase.DatabaseProvider.ZONKY;
import static org.assertj.core.api.Assertions.assertThat;

import io.zonky.test.db.AutoConfigureEmbeddedDatabase;
import java.io.IOException;
import java.net.URI;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.context.properties.bind.Binder;
import org.springframework.boot.context.properties.source.ConfigurationPropertySources;
import org.springframework.boot.env.YamlPropertySourceLoader;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.core.env.PropertySource;
import org.springframework.core.io.ClassPathResource;
import org.springframework.jdbc.core.simple.JdbcClient;

/**
 * GUARD — Всі. Свої always has its 25 collections (ADR-0014 and ADR-0020, addenda 2026-12-03). With
 * the cap of 300 per source and the brand page's «more than 20» rule its brand page shrank to four
 * collections twice. This test takes the REAL application-dev.yml and the importer built from it,
 * reads a feed with the 25 listed collections and 3 others (20 clothing products each) and stores
 * the pass with the cap the job would use. It fails when the list is no longer 25, when a
 * collection gets more or fewer than 15 cards, or when a source cap (300) is applied again.
 * The frontend half of the rule (a collection with 1 card is offered) is guarded in
 * frontend/src/features/catalog/collections.test.tsx. Do not change these numbers without the team lead.
 */
@SpringBootTest
@AutoConfigureEmbeddedDatabase(provider = ZONKY)
class VsiSvoiCollectionsGuardTest {

    static final int COLLECTIONS = 25;
    static final int PER_COLLECTION = 15;
    static final List<String> NOT_LISTED = List.of("TATTOOSHKA", "Gepur", "SIL'");

    final FakeWeb web = new FakeWeb();

    @Autowired
    CatalogSyncService sync;

    @Autowired
    CatalogSourceRepository sourceRows;

    @Autowired
    JdbcClient jdbc;

    @Test
    void theDevConfigListsTwentyFiveCollectionsFifteenEachAndNoCap() throws IOException {
        ImportProperties dev = devConfig();
        ImportProperties.Source vsisvoi = vsisvoi(dev);

        assertThat(vsisvoi.collections()).as("the fixed list of collections").hasSize(COLLECTIONS);
        assertThat(vsisvoi.maxPerCollection()).isEqualTo(PER_COLLECTION);
        assertThat(dev.maxProductsPerSource("vsisvoi")).as("no 300 cap for Всі. Свої").isZero();
        assertThat(dev.maxProductsPerSourceOverrides()).doesNotContainKey("vsisvoi");
        assertThat(dev.sources()).filteredOn(source -> !source.code().equals("vsisvoi"))
            .allSatisfy(source -> assertThat(dev.maxProductsPerSource(source.code()))
                .as("the other sources keep the cap of 300").isEqualTo(300));
    }

    @Test
    void anImportOfTheFeedGivesTwentyFiveCollectionsOfFifteenCards() throws IOException {
        ImportProperties dev = devConfig();
        List<String> listed = vsisvoi(dev).collections();
        List<String> all = new ArrayList<>(listed);
        all.addAll(NOT_LISTED);
        web.answer("https://vsisvoi.ua/facebook-feed.xml", 200, Map.of("content-type", List.of("text/xml")),
            feed(all, 20));
        CatalogImporter importer = CatalogImportConfig.importers(dev).getFirst();
        assertThat(importer).isInstanceOf(VsiSvoiFeedImporter.class);

        // A code of its own: the test database is shared with other tests.
        String code = "vsisvoi-" + UUID.randomUUID().toString().substring(0, 8);
        UUID sourceId = sync.registerSource(code, "https://vsisvoi.ua", "Всі. Свої");
        PoliteFetcher fetcher = web.fetcher("vsisvoi.ua", 100);
        fetcher.loadRobots();
        Crawl crawl = sync.beginCrawl(code, sourceRows.crawlState(code).orElseThrow(),
            dev.maxProductsPerSource("vsisvoi"));
        importer.crawl(fetcher, crawl);
        sync.applyCrawl(code, crawl);

        Map<String, Long> perCollection = new java.util.TreeMap<>();
        jdbc.sql("""
                SELECT sb.name, count(*) AS cards FROM products p
                JOIN source_brands sb ON sb.id = p.source_brand_id
                WHERE p.source_id = :source AND p.status = 'published'
                GROUP BY sb.name
                """)
            .param("source", sourceId)
            .query((rs, n) -> Map.entry(rs.getString("name"), rs.getLong("cards")))
            .list()
            .forEach(row -> perCollection.put(row.getKey(), row.getValue()));
        assertThat(perCollection.keySet()).as("exactly the listed collections").containsExactlyInAnyOrderElementsOf(listed);
        assertThat(perCollection.values()).as("15 cards of each").allSatisfy(n -> assertThat(n).isEqualTo(PER_COLLECTION));
        assertThat(perCollection.values().stream().mapToLong(Long::longValue).sum())
            .as("25 × 15 = 375: more than the 300 cap of the other sources").isEqualTo(COLLECTIONS * PER_COLLECTION);
    }

    @Test
    void aCollectionWithFewerCardsKeepsThemAll() throws IOException {
        VsiSvoiFeedImporter importer = new VsiSvoiFeedImporter("vsisvoi", URI.create("https://vsisvoi.ua"),
            List.of("FROMUS", "Rozmova"), PER_COLLECTION);
        List<ImportedItem> items = importer.select(VsiSvoiFeedImporter.parse(
            new java.io.ByteArrayInputStream(feed(List.of("FROMUS", "Rozmova", "TATTOOSHKA"), 3)
                .getBytes(java.nio.charset.StandardCharsets.UTF_8)), Integer.MAX_VALUE));
        assertThat(items).extracting(ImportedItem::brandName)
            .containsOnly("FROMUS", "Rozmova").hasSize(6);
    }

    /**
     * Found on the first real run (2026-12-03): FROMUS got 9 cards, because the parser counted
     * products it later dropped (no price) towards the 15. Broken products must not use up the share.
     */
    @Test
    void productsTheParserDropsDoNotUseUpACollectionsShare() throws IOException {
        StringBuilder xml = new StringBuilder(feed(List.of("FROMUS"), 20));
        // 10 broken FROMUS products first in the feed: no price, so the parser drops them.
        StringBuilder broken = new StringBuilder();
        for (int n = 0; n < 10; n++) {
            broken.append(item(9000 + n, "BROKEN-" + n, "FROMUS", "Сукня без ціни", "S",
                "Товари для жінок &gt; Одяг &gt; Сукні", "Жіночі сукні").replace("<g:price>2400 UAH</g:price>", ""));
        }
        int start = xml.indexOf("<item>");
        xml.insert(start, broken);
        VsiSvoiFeedImporter importer = new VsiSvoiFeedImporter("vsisvoi", URI.create("https://vsisvoi.ua"),
            List.of("FROMUS"), PER_COLLECTION);
        web.answer("https://vsisvoi.ua/facebook-feed.xml", 200, Map.of("content-type", List.of("text/xml")),
            xml.toString());
        PoliteFetcher fetcher = web.fetcher("vsisvoi.ua", 100);
        fetcher.loadRobots();
        Crawl crawl = Crawl.fresh();

        importer.crawl(fetcher, crawl);

        assertThat(crawl.read()).as("15 good FROMUS cards, the 10 broken ones not counted").hasSize(PER_COLLECTION);
    }

    // ---------- helpers ----------

    static ImportProperties devConfig() throws IOException {
        List<PropertySource<?>> yaml = new YamlPropertySourceLoader()
            .load("dev", new ClassPathResource("application-dev.yml"));
        return new Binder(ConfigurationPropertySources.from(yaml)).bindOrCreate("fulla.import", ImportProperties.class);
    }

    private static ImportProperties.Source vsisvoi(ImportProperties dev) {
        return dev.sources().stream().filter(source -> source.code().equals("vsisvoi")).findFirst().orElseThrow();
    }

    /** A Merchant feed: {@code perCollection} dresses of each collection, two sizes each, and a mug. */
    static String feed(List<String> collections, int perCollection) {
        StringBuilder xml = new StringBuilder("""
            <?xml version="1.0" encoding="UTF-8"?>
            <rss xmlns:g="http://base.google.com/ns/1.0" version="2.0"><channel><title>Vsisvoi</title>
            """);
        int id = 1;
        for (int n = 0; n < perCollection; n++) {
            for (int c = 0; c < collections.size(); c++) {
                String group = "G-" + c + "-" + n;
                for (String size : List.of("S", "M")) {
                    xml.append(item(id++, group, collections.get(c), "Сукня " + group, size,
                        "Товари для жінок &gt; Одяг &gt; Сукні", "Жіночі сукні"));
                }
            }
        }
        for (String collection : collections) {
            xml.append(item(id++, "MUG-" + id, collection, "Чашка", null, "Дім &gt; Посуд", "Чашки"));
        }
        return xml.append("</channel></rss>").toString();
    }

    private static String item(int id, String group, String brand, String title, String size, String category,
            String type) {
        return """
            <item>
              <g:id>%d</g:id><g:title>%s</g:title><g:item_group_id>%s</g:item_group_id>
              <g:google_product_category>%s</g:google_product_category><g:product_type>%s</g:product_type>
              <g:link>https://vsisvoi.ua/store/%s</g:link>
              <g:image_link>https://media2.vsisvoi.ua/uploads/%s.jpg</g:image_link>
              <g:availability>in_stock</g:availability><g:price>2400 UAH</g:price>
              <g:brand>%s</g:brand>%s
            </item>
            """.formatted(id, title, group, category, type, group.toLowerCase(), group,
                brand.replace("&", "&amp;").replace("'", "&apos;"),
                size == null ? "" : "<g:size>" + size + "</g:size>");
    }
}
