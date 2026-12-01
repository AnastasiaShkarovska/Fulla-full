package ua.fulla.catalogimport;

import static io.zonky.test.db.AutoConfigureEmbeddedDatabase.DatabaseProvider.ZONKY;
import static org.assertj.core.api.Assertions.assertThat;

import io.zonky.test.db.AutoConfigureEmbeddedDatabase;
import java.io.ByteArrayInputStream;
import java.io.IOException;
import java.net.URI;
import java.nio.charset.StandardCharsets;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.jdbc.core.simple.JdbcClient;
import ua.fulla.products.ProductColor;
import ua.fulla.products.ProductSize;
import ua.fulla.products.StockCandidate;

/**
 * Low stock per size (ADR-0014, addendum 2026-12-02 (3)): the number of items left is read where
 * a source states it — the product page of Всі. Свої, the stock fields of a Facebook feed, YML
 * (YmlFeedTest) — and kept on embedded Postgres across feed runs that state none.
 */
@SpringBootTest
@AutoConfigureEmbeddedDatabase(provider = ZONKY)
class LowStockTest {

    @Autowired
    CatalogSyncService sync;

    @Autowired
    JdbcClient jdbc;

    UUID sourceId;

    @BeforeEach
    void newSource() {
        String code = "s-" + UUID.randomUUID().toString().substring(0, 8);
        sourceId = sync.registerSource(code, "https://" + code + ".example.com");
    }

    // ---------- reading the counts ----------

    @Test
    void vsiSvoiProductPageStatesItemsLeftPerSize() {
        VsiSvoiFeedImporter importer = new VsiSvoiFeedImporter(URI.create("https://vsisvoi.ua"));

        assertThat(importer.readsStockPages()).isTrue();
        // 28 says «Залишилось 3 шт»; 26, 30, 32 are «В наявності» (many: no number).
        assertThat(importer.stockFromPage(Fixtures.text("vsisvoi-product-sizes.html"))).isEqualTo(Map.of("28", 3));
        assertThat(importer.stockFromPage("<html><body>no sizes</body></html>")).as("not a product page").isNull();
        assertThat(importer.stockFromPage("""
            <label class="js-size-value" data-availability="Залишився 1 шт."><div class="size">XS</div></label>
            <label class="js-size-value" data-availability="Залишилось 2 шт"><div class="size">S</div></label>
            <label class="js-size-value" data-availability="В наявності"><div class="size">XXL</div></label>"""))
            .isEqualTo(Map.of("XS", 1, "S", 2));
    }

    @Test
    void otherSourcesReadNoProductPagesForStock() {
        assertThat(GenericSiteImporter.demoSource("gunia", URI.create("https://guniaproject.com.ua"), "Gunia")
            .readsStockPages()).isFalse();
    }

    @Test
    void pageCountsGoOnInStockSizesOnlyAndAnUnreadPageClearsThem() {
        List<ProductSize> sizes = List.of(new ProductSize("XS", true), new ProductSize("s", true),
            new ProductSize("M", false), new ProductSize("XXL", true, 7));

        assertThat(CatalogImportJob.withStock(sizes, Map.of("XS", 1, "S", 2, "M", 1))).containsExactly(
            new ProductSize("XS", true, 1), new ProductSize("s", true, 2), new ProductSize("M", false, null),
            new ProductSize("XXL", true, null));
        assertThat(CatalogImportJob.withStock(sizes, null)).extracting(ProductSize::quantity)
            .containsOnlyNulls();
    }

    @Test
    void facebookFeedStockFieldsGiveTheCountWithOrWithoutTheGNamespace() throws IOException {
        String feed = """
            <rss xmlns:g="http://base.google.com/ns/1.0"><channel>
            %s%s%s%s
            </channel></rss>""".formatted(
            item("H1", "XS", "in_stock", "<g:quantity_to_sell_on_facebook>1</g:quantity_to_sell_on_facebook>"),
            item("H1", "S", "in_stock", "<inventory>2</inventory>"),
            item("H1", "XXL", "in_stock", ""),
            item("H1", "M", "out_of_stock", "<g:inventory>0</g:inventory>"));
        MerchantFeed.Parsed parsed = MerchantFeed.parse(new ByteArrayInputStream(feed.getBytes(StandardCharsets.UTF_8)),
            50, 50, false, (brand, type) -> "Бренд");

        assertThat(parsed.items().getFirst().sizes()).containsExactly(
            new ProductSize("XS", true, 1), new ProductSize("S", true, 2), new ProductSize("XXL", true, null),
            new ProductSize("M", false, null));
    }

    private static String item(String group, String size, String availability, String stock) {
        return """
            <item><g:id>%1$s-%2$s</g:id><g:item_group_id>%1$s</g:item_group_id><g:title>Худі бежеве</g:title>
            <g:link>https://shop.example.com/%1$s</g:link><g:image_link>https://shop.example.com/%1$s.jpg</g:image_link>
            <g:price>1900 UAH</g:price><g:availability>%3$s</g:availability><g:size>%2$s</g:size>%4$s</item>
            """.formatted(group, size, availability, stock);
    }

    // ---------- keeping them (embedded Postgres) ----------

    @Test
    void stockCheckOrderNeverCheckedFirstThenOldest() {
        sync.apply(sourceId, CatalogSyncTest.complete(hoodie("A"), hoodie("B"), hoodie("C")));
        List<StockCandidate> first = sync.stockCandidates(sourceId, 10);
        assertThat(first).hasSize(3);

        sync.saveStock(first.get(0).id(), first.get(0).sizes());
        List<StockCandidate> next = sync.stockCandidates(sourceId, 2);
        assertThat(next).extracting(StockCandidate::id).doesNotContain(first.get(0).id());
        assertThat(sync.stockCandidates(sourceId, 3).getLast().id()).as("the checked one comes last")
            .isEqualTo(first.get(0).id());
    }

    @Test
    void countsFromThePageStayOverAFeedThatStatesNoneWhileTheSizeIsInStock() {
        sync.apply(sourceId, CatalogSyncTest.complete(hoodie("H")));
        StockCandidate card = sync.stockCandidates(sourceId, 1).getFirst();
        sync.saveStock(card.id(), CatalogImportJob.withStock(card.sizes(), Map.of("XS", 1, "S", 1, "L", 2)));

        // The next feed run: the same sizes, no counts, L now sold out.
        sync.apply(sourceId, CatalogSyncTest.complete(hoodie("H", new ProductSize("XS", true),
            new ProductSize("S", true), new ProductSize("L", false), new ProductSize("XXL", true))));

        assertThat(sizesOf(card.id())).containsExactly(
            new ProductSize("XS", true, 1), new ProductSize("S", true, 1), new ProductSize("L", false, null),
            new ProductSize("XXL", true, null));
    }

    @Test
    void aCardNeverCheckedFollowsItsSourceExactly() {
        // One By One / YML: the source states the count itself; a later run without it means no count.
        sync.apply(sourceId, CatalogSyncTest.complete(hoodie("Y", new ProductSize("S", true, 2))));
        sync.apply(sourceId, CatalogSyncTest.complete(hoodie("Y", new ProductSize("S", true))));
        UUID id = sync.stockCandidates(sourceId, 1).getFirst().id();

        assertThat(sizesOf(id)).containsExactly(new ProductSize("S", true, null));
    }

    private List<ProductSize> sizesOf(UUID id) {
        return sync.stockCandidates(sourceId, 10).stream().filter(card -> card.id().equals(id)).findFirst()
            .orElseThrow().sizes();
    }

    private static ImportedItem hoodie(String externalId, ProductSize... sizes) {
        List<ProductSize> list = sizes.length == 0
            ? List.of(new ProductSize("XS", true), new ProductSize("S", true), new ProductSize("L", true),
                new ProductSize("XXL", true))
            : List.of(sizes);
        return new ImportedItem(externalId, "CREATIVE DEPO", "Худі бежеве", 1900,
            "https://cdn.example.com/" + externalId + ".jpg", "https://shop.example.com/" + externalId, true, list,
            List.of(new ProductColor("бежевий", "#D9C4A5")), null, "Худі");
    }
}
