package ua.fulla.catalogimport;

import static io.zonky.test.db.AutoConfigureEmbeddedDatabase.DatabaseProvider.ZONKY;
import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.csrf;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.content;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.jayway.jsonpath.JsonPath;
import io.zonky.test.db.AutoConfigureEmbeddedDatabase;
import java.time.Duration;
import java.time.OffsetDateTime;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import java.util.concurrent.Callable;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.context.ApplicationContext;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.http.MediaType;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.mock.web.MockHttpSession;
import org.springframework.test.web.servlet.MockMvc;
import ua.fulla.products.ProductColor;
import ua.fulla.products.ProductSize;

/**
 * Storing imported items on embedded Postgres (ADR-0014, data-model.md §5.4 T-15…T-18) and the
 * imported cards in {@code GET /api/feed}. Every test uses its own source, so tests don't see
 * each other's cards. Nothing here touches the network.
 */
@SpringBootTest
@AutoConfigureMockMvc
@AutoConfigureEmbeddedDatabase(provider = ZONKY)
class CatalogSyncTest {

    @Autowired
    CatalogSyncService sync;

    @Autowired
    JdbcClient jdbc;

    @Autowired
    MockMvc mvc;

    @Autowired
    ApplicationContext context;

    String code;
    UUID sourceId;

    @BeforeEach
    void newSource() {
        code = "t-" + UUID.randomUUID().toString().substring(0, 8);
        sourceId = sync.registerSource(code, "https://" + code + ".example.com");
    }

    // ---------- whole catalogue: passes over several runs (ADR-0014, addendum 2026-12-01) ----------

    @Autowired
    CatalogSourceRepository sourceRows;

    /** One run: begin (a pass starts if none goes on), let {@code read} fill the crawl, store. */
    RunStatus run(java.util.function.Consumer<Crawl> read) {
        Crawl crawl = sync.beginCrawl(code, sourceRows.crawlState(code).orElseThrow());
        read.accept(crawl);
        return sync.applyCrawl(code, crawl);
    }

    static String pageOf(String externalId) {
        return "https://shop.example.com/" + externalId;
    }

    @Test
    void aCompletePassHidesTheCardsItDidNotSeeAndKeepsTheUnchangedOnes() {
        run(crawl -> {
            for (String id : List.of("A", "B", "C")) {
                crawl.store(item(id, 1000, true), pageOf(id), "2026-11-01");
            }
            crawl.completePass();
        });
        assertThat(card("C").get("source_page_url")).isEqualTo(pageOf("C"));
        assertThat(card("C").get("source_lastmod")).isEqualTo("2026-11-01");

        // Next pass: A changed, B the same lastmod (no request: only "unchanged"), C gone.
        run(crawl -> {
            crawl.store(item("A", 1200, true), pageOf("A"), "2026-11-20");
            crawl.unchanged(pageOf("B"));
            crawl.completePass();
        });

        assertThat(card("A").get("price_uah")).isEqualTo(1200);
        assertThat(card("A").get("status")).isEqualTo("published");
        assertThat(card("B").get("status")).as("unchanged on the site").isEqualTo("published");
        assertThat(card("C").get("status")).as("no longer on the site: hidden, not deleted").isEqualTo("draft");
        assertThat(sourceRows.crawlState(code).orElseThrow().passInProgress()).isFalse();
        assertThat(sourceRows.crawlState(code).orElseThrow().passCompletedAt()).isNotNull();
    }

    // ---------- cards without a photo are never shown ----------

    @Test
    void anItemWhosePhotoDoesNotOpenIsSkippedAndItsCardHidden() throws Exception {
        run(crawl -> {
            for (String id : List.of("A", "B")) {
                crawl.store(item(id, 1000, true), pageOf(id), "2026-11-01");
            }
        });
        assertThat(card("B").get("status")).isEqualTo("published");
        String b = card("B").get("id").toString();

        // The next run: B's photo is a 404 now (the import job's photo check says no).
        Crawl crawl = sync.beginCrawl(code, sourceRows.crawlState(code).orElseThrow());
        crawl.store(item("A", 1100, true), pageOf("A"), "2026-11-02");
        crawl.store(item("B", 1100, true), pageOf("B"), "2026-11-02");
        crawl.store(item("C", 900, true), pageOf("C"), "2026-11-02");
        sync.applyCrawl(code, crawl, item -> !item.externalId().equals("B") && !item.externalId().equals("C"));

        assertThat(card("A").get("price_uah")).isEqualTo(1100);
        assertThat(card("B").get("status")).as("hidden, not deleted").isEqualTo("draft");
        assertThat(card("B").get("price_uah")).as("not stored").isEqualTo(1000);
        assertThat(rows()).as("C never stored").noneMatch(row -> "C".equals(row.get("external_id")));
        String json = mvc.perform(get("/api/feed?limit=1000")).andExpect(status().isOk())
            .andReturn().getResponse().getContentAsString();
        assertThat(JsonPath.<List<Object>>read(json, "$.items[?(@.id=='" + b + "')]")).isEmpty();
    }

    @Test
    void aCardWithoutAPhotoCannotExistSoTheCatalogueNeverReturnsOne() throws Exception {
        run(crawl -> crawl.store(item("P", 1000, true), pageOf("P"), "2026-11-01"));
        String id = card("P").get("id").toString();
        // products_one_photo_source / products_import_photo_url: no photo is refused by the database.
        assertThatThrownBy(() -> jdbc.sql("UPDATE products SET photo_url = NULL WHERE id = :id")
                .param("id", UUID.fromString(id)).update())
            .isInstanceOf(DataIntegrityViolationException.class);
        assertThatThrownBy(() -> jdbc.sql("UPDATE products SET photo_url = '' WHERE id = :id")
                .param("id", UUID.fromString(id)).update())
            .isInstanceOf(DataIntegrityViolationException.class);
        String json = mvc.perform(get("/api/feed?limit=1000")).andExpect(status().isOk())
            .andReturn().getResponse().getContentAsString();
        List<String> photos = JsonPath.read(json, "$.items[*].photoUrl");
        assertThat(photos).allMatch(url -> url != null && url.startsWith("https://"));
        assertThat(feedCard(json, id).get("photoUrl")).isEqualTo("https://cdn.example.com/P.jpg");
    }

    // ---------- the cap per source (ADR-0014, addendum 2026-12-02) ----------

    /** One run with the cap. */
    RunStatus run(int cap, java.util.function.Consumer<Crawl> read) {
        Crawl crawl = sync.beginCrawl(code, sourceRows.crawlState(code).orElseThrow(), cap);
        read.accept(crawl);
        return sync.applyCrawl(code, crawl);
    }

    long published() {
        return rows().stream().filter(row -> "published".equals(row.get("status"))).count();
    }

    @Test
    void cardsOverTheCapAreHiddenNotDeletedAndTheNewestStay() {
        // Five Published cards from before the cap (like Всі. Свої with 495), A the oldest.
        run(crawl -> {
            for (String id : List.of("A", "B", "C", "D", "E")) {
                crawl.store(item(id, 1000, true), pageOf(id), null);
            }
            crawl.completePass();
        });
        setPublishedAt(sourceId, "A", "2026-11-01T10:00:00Z");
        setPublishedAt(sourceId, "B", "2026-11-02T10:00:00Z");
        setPublishedAt(sourceId, "C", "2026-11-03T10:00:00Z");
        setPublishedAt(sourceId, "D", "2026-11-04T10:00:00Z");
        setPublishedAt(sourceId, "E", "2026-11-05T10:00:00Z");

        Crawl crawl = sync.beginCrawl(code, sourceRows.crawlState(code).orElseThrow(), 3);

        assertThat(rows()).as("nothing deleted").hasSize(5);
        assertThat(card("A").get("status")).isEqualTo("draft");
        assertThat(card("B").get("status")).isEqualTo("draft");
        assertThat(card("B").get("published_at")).as("hidden like a card gone from the site").isNull();
        assertThat(List.of(card("C"), card("D"), card("E"))).allSatisfy(row ->
            assertThat(row.get("status")).isEqualTo("published"));
        assertThat(crawl.capReached()).as("full, but its cards are not seen in this pass yet").isFalse();
    }

    @Test
    void theUpdateRunOfAFullSourceNeverGoesOverTheCap() {
        run(3, crawl -> {
            for (String id : List.of("A", "B", "C", "D")) {
                crawl.store(item(id, 1000, true), pageOf(id), null);
            }
            crawl.completePass();
        });
        assertThat(published()).as("the first pass stops at the cap").isEqualTo(3);
        assertThat(rows()).extracting(row -> row.get("external_id")).containsExactlyInAnyOrder("A", "B", "C");

        // The hourly update: the site has two new items; A has a new price.
        run(3, crawl -> {
            for (String id : List.of("N1", "A", "B", "N2", "C")) {
                crawl.store(item(id, id.equals("A") ? 1500 : 1000, true), pageOf(id), null);
            }
            crawl.completePass();
        });

        assertThat(published()).isEqualTo(3);
        assertThat(card("A").get("price_uah")).as("its cards are refreshed").isEqualTo(1500);
        assertThat(rows()).extracting(row -> row.get("external_id")).doesNotContain("N1", "N2");
    }

    /** The source's cap as the job takes it: 3 for every source, 0 (none) for {@code uncapped}. */
    static int capOf(String source, String uncapped) {
        ImportProperties properties = new org.springframework.boot.context.properties.bind.Binder(
            new org.springframework.boot.context.properties.source.MapConfigurationPropertySource(Map.of(
                "fulla.import.max-products-per-source", "3",
                "fulla.import.max-products-per-source-overrides." + uncapped, "0")))
            .bindOrCreate("fulla.import", ImportProperties.class);
        return properties.maxProductsPerSource(source);
    }

    @Test
    void aSourceWithOverrideZeroHasNoCapAndTheOthersStayCapped() {
        String capped = code;
        UUID cappedId = sourceId;
        code = "t-" + UUID.randomUUID().toString().substring(0, 8);
        sourceId = sync.registerSource(code, "https://" + code + ".example.com");
        String uncapped = code;
        List<String> catalogue = List.of("A", "B", "C", "D", "E");

        // Like Всі. Свої before the exception: the cap of 3 hid two of its cards.
        run(3, crawl -> {
            for (String id : catalogue) {
                crawl.store(item(id, 1000, true), pageOf(id), null);
            }
            crawl.completePass();
        });
        assertThat(published()).isEqualTo(3);

        // With the override 0 the next pass takes the whole catalogue and republishes them.
        run(capOf(uncapped, uncapped), crawl -> {
            for (String id : catalogue) {
                crawl.store(item(id, 1000, true), pageOf(id), null);
            }
            assertThat(crawl.capReached()).isFalse();
            crawl.completePass();
        });
        assertThat(published()).as("no cap for the source with override 0").isEqualTo(5);

        // Any other source keeps the cap as before.
        code = capped;
        sourceId = cappedId;
        run(capOf(capped, uncapped), crawl -> {
            for (String id : catalogue) {
                crawl.store(item(id, 1000, true), pageOf(id), null);
            }
            crawl.completePass();
        });
        assertThat(published()).as("capped at 3").isEqualTo(3);
        assertThat(rows()).hasSize(3);
    }

    @Test
    void aCardGoneFromTheSiteMakesRoomForTheNextNewItem() {
        run(2, crawl -> {
            crawl.store(item("A", 1000, true), pageOf("A"), null);
            crawl.store(item("B", 1000, true), pageOf("B"), null);
            crawl.completePass();
        });
        // B is gone: the walk reaches the end of the catalogue and hides it.
        run(2, crawl -> {
            crawl.store(item("A", 1000, true), pageOf("A"), null);
            crawl.store(item("N1", 1000, true), pageOf("N1"), null);
            crawl.completePass();
        });
        assertThat(card("B").get("status")).isEqualTo("draft");
        assertThat(published()).isEqualTo(1);

        run(2, crawl -> {
            crawl.store(item("A", 1000, true), pageOf("A"), null);
            crawl.store(item("N1", 1000, true), pageOf("N1"), null);
            crawl.completePass();
        });
        assertThat(card("N1").get("status")).isEqualTo("published");
        assertThat(published()).isEqualTo(2);
    }

    @Test
    void capZeroHidesNothingAndTakesEveryItem() {
        run(0, crawl -> {
            for (int i = 0; i < 12; i++) {
                crawl.store(item("X" + i, 1000, true), pageOf("X" + i), null);
            }
            crawl.completePass();
        });

        assertThat(published()).isEqualTo(12);
    }

    @Test
    void aPassGoesOnFromItsCursorAndHidesNothingBeforeItsEnd() {
        run(crawl -> {
            crawl.store(item("A", 1000, true), pageOf("A"), null);
            crawl.store(item("B", 1000, true), pageOf("B"), null);
            crawl.completePass();
        });
        // Pass 2, run 1: only A so far, the budget ran out.
        assertThat(run(crawl -> {
            crawl.store(item("A", 1000, true), pageOf("A"), null);
            crawl.stopAt("sitemap|" + pageOf("A"));
        })).isEqualTo(RunStatus.OK);
        CrawlState middle = sourceRows.crawlState(code).orElseThrow();
        assertThat(middle.passInProgress()).isTrue();
        assertThat(middle.cursor()).isEqualTo("sitemap|" + pageOf("A"));
        assertThat(card("B").get("status")).as("the pass is not over yet").isEqualTo("published");

        // Run 2 gets the cursor and the same pass; it ends without B.
        run(crawl -> {
            assertThat(crawl.cursor()).isEqualTo("sitemap|" + pageOf("A"));
            assertThat(crawl.passStartedAt()).isEqualTo(middle.passStartedAt());
            assertThat(crawl.known(pageOf("B"))).isNotNull();
            crawl.completePass();
        });
        assertThat(card("B").get("status")).isEqualTo("draft");
        assertThat(card("A").get("status")).isEqualTo("published");
    }

    @Test
    void aPassWithAPageThatFailedHidesNothing() {
        run(crawl -> {
            crawl.store(item("A", 1000, true), pageOf("A"), null);
            crawl.store(item("B", 1000, true), pageOf("B"), null);
            crawl.completePass();
        });
        // Run 1 of the next pass: a page failed (e.g. a timeout) — the pass is no longer clean.
        assertThat(run(crawl -> {
            crawl.markIncomplete();
            crawl.stopAt("sitemap|x");
        })).isEqualTo(RunStatus.PARTIAL);
        // Run 2 ends the pass cleanly, but B may only have been missed by the failure.
        run(crawl -> {
            crawl.store(item("A", 1000, true), pageOf("A"), null);
            crawl.completePass();
        });

        assertThat(card("B").get("status")).isEqualTo("published");
    }

    @Test
    void aFeedThatAnswered304HidesNothingAndKeepsItsValidators() {
        run(crawl -> {
            crawl.store(item("A", 1000, true), pageOf("A"), null);
            crawl.listingValidators("W/\"v1\"", "Tue, 01 Dec 2026 05:02:51 GMT");
            crawl.completePass();
        });
        run(crawl -> {
            assertThat(crawl.listingEtag()).isEqualTo("W/\"v1\"");
            crawl.listingNotModified();
            crawl.completePass();
        });

        assertThat(card("A").get("status")).isEqualTo("published");
    }

    // ---------- dev size check: the sample of stored cards ----------

    @Autowired
    ua.fulla.products.ProductService products;

    @Test
    void sizeCheckSamplesOnlyPublishedCardsOfTheSourceWithTheirSizes() {
        ImportedItem jeans = new ImportedItem("047-130-0039", "MINNIM", "Джинси прямі", 4300,
            "https://cdn.example.com/j.jpg", "https://shop.example.com/jeans", true,
            List.of(new ProductSize("26", true), new ProductSize("32", false)), List.of(), null, null);
        sync.apply(sourceId, new ImportBatch(List.of(jeans, item("sold-out", 900, false)), true));

        assertThat(products.sampleImported(sourceId, 5)).containsExactly(new ua.fulla.products.ImportedSample(
            "Джинси прямі", "https://shop.example.com/jeans",
            List.of(new ProductSize("26", true), new ProductSize("32", false))));
        assertThat(products.sampleImported(UUID.randomUUID(), 5)).isEmpty();
    }

    // ---------- ADR-0020: marketplace sources ----------

    @Test
    void marketplaceNameFollowsTheImporterOnEveryStart() {
        assertThat(marketplaceName(code)).as("a plain source").isNull();

        assertThat(sync.registerSource(code, "https://" + code + ".example.com", "Всі. Свої")).isEqualTo(sourceId);
        assertThat(marketplaceName(code)).isEqualTo("Всі. Свої");

        sync.registerSource(code, "https://" + code + ".example.com");
        assertThat(marketplaceName(code)).as("no longer a marketplace").isNull();
    }

    @Test
    void vsiSvoiIsAMarketplaceAndTheOtherSourcesAreNot() {
        assertThat(new VsiSvoiFeedImporter(java.net.URI.create("https://vsisvoi.ua")).marketplaceName())
            .isEqualTo("Всі. Свої");
        CatalogImporter plain = new CatalogImporter() {
            public String code() { return "plain"; }
            public java.net.URI baseUrl() { return java.net.URI.create("https://plain.example.com"); }
            public void crawl(PoliteFetcher fetcher, Crawl crawl) { }
        };
        assertThat(plain.marketplaceName()).isNull();
    }

    private String marketplaceName(String sourceCode) {
        return jdbc.sql("SELECT marketplace_name FROM catalog_sources WHERE code = :c")
            .param("c", sourceCode).query((rs, n) -> java.util.Optional.ofNullable(rs.getString(1)))
            .single().orElse(null);
    }

    // ---------- T-15: upsert ----------

    @Test
    void sameExternalIdIsStoredOnceWithinARunAndAcrossRuns() {
        sync.apply(sourceId, complete(item("A", 1000, true), item("A", 1200, true)));
        sync.apply(sourceId, complete(item("A", 1000, true)));

        assertThat(rows()).hasSize(1);
        assertThat(card("A").get("price_uah")).as("first occurrence of a run wins").isEqualTo(1000);
    }

    @Test
    void newPriceAndSizesUpdateTheCardAndKeepItsFeedPosition() {
        sync.apply(sourceId, complete(item("A", 1000, true)));
        OffsetDateTime publishedAt = publishedAt("A");

        ImportedItem changed = new ImportedItem("A", "Test Brand", "Нова назва", 1350, "https://cdn.example.com/a2.jpg",
            "https://shop.example.com/a", true, List.of(new ProductSize("L", true)), List.of(), "Льон 100%", null);
        RunStatus status = sync.apply(sourceId, complete(changed));

        Map<String, Object> row = card("A");
        assertThat(status).isEqualTo(RunStatus.OK);
        assertThat(row.get("price_uah")).isEqualTo(1350);
        assertThat(row.get("name")).isEqualTo("Нова назва");
        assertThat(row.get("sizes").toString()).isEqualTo("[{\"label\": \"L\", \"available\": true}]");
        assertThat(row.get("colors")).as("empty list stored as NULL").isNull();
        assertThat(row.get("description")).isNull();
        assertThat(row.get("status")).isEqualTo("published");
        assertThat(publishedAt("A")).isEqualTo(publishedAt);
    }

    @Test
    void outOfStockItemGoesToDraftAndBackToTheEndOfTheFeedWhenAvailableAgain() {
        sync.apply(sourceId, complete(item("A", 1000, true)));
        OffsetDateTime first = publishedAt("A");

        sync.apply(sourceId, complete(item("A", 1000, false)));
        assertThat(card("A").get("status")).isEqualTo("draft");
        assertThat(card("A").get("published_at")).isNull();

        sync.apply(sourceId, complete(item("A", 1000, true)));
        assertThat(card("A").get("status")).isEqualTo("published");
        assertThat(publishedAt("A")).isAfter(first);
    }

    // ---------- T-16: hide missing items ----------

    @Test
    void itemsMissingFromACompleteRunAreHiddenNotDeleted() {
        sync.apply(sourceId, complete(item("A", 1000, true), item("B", 2000, true)));

        sync.apply(sourceId, complete(item("A", 1000, true)));

        assertThat(rows()).hasSize(2);
        assertThat(card("A").get("status")).isEqualTo("published");
        assertThat(card("B").get("status")).isEqualTo("draft");
        assertThat(card("B").get("published_at")).isNull();
    }

    @Test
    void anIncompleteRunHidesNothing() {
        sync.apply(sourceId, complete(item("A", 1000, true), item("B", 2000, true)));

        RunStatus status = sync.apply(sourceId, new ImportBatch(List.of(item("A", 1100, true)), false));

        assertThat(status).isEqualTo(RunStatus.PARTIAL);
        assertThat(card("A").get("price_uah")).as("what was read is still stored").isEqualTo(1100);
        assertThat(card("B").get("status")).isEqualTo("published");
    }

    @Test
    void anEmptyCompleteRunHidesAllCardsOfThatSourceOnly() {
        sync.apply(sourceId, complete(item("A", 1000, true)));
        UUID otherSource = sync.registerSource(code + "-x", "https://other.example.com");
        sync.apply(otherSource, complete(item("A", 1000, true)));

        sync.apply(sourceId, complete());

        assertThat(card("A").get("status")).isEqualTo("draft");
        assertThat(jdbc.sql("SELECT status FROM products WHERE source_id = :s").param("s", otherSource)
            .query(String.class).single()).isEqualTo("published");
    }

    // ---------- T-18: run-interval gate ----------

    private static final Duration SIX_HOURS = Duration.ofHours(6);

    private void lastRunAgo(String interval) {
        jdbc.sql("UPDATE catalog_sources SET last_run_at = now() - CAST(:i AS interval) WHERE code = :c")
            .param("i", interval)
            .param("c", code)
            .update();
    }

    @Test
    void aSourceCanBeClaimedOnlyOnceInSixHoursByDefault() {
        assertThat(sync.claimRun(code, SIX_HOURS)).isTrue();
        assertThat(sync.claimRun(code, SIX_HOURS)).isFalse();

        lastRunAgo("5 hours 59 minutes");
        assertThat(sync.claimRun(code, SIX_HOURS)).isFalse();

        lastRunAgo("6 hours 1 minute");
        assertThat(sync.claimRun(code, SIX_HOURS)).isTrue();
    }

    @Test
    void theGateUsesTheGivenInterval() {
        Duration oneHour = Duration.ofHours(1);
        assertThat(sync.claimRun(code, oneHour)).isTrue();

        lastRunAgo("59 minutes");
        assertThat(sync.claimRun(code, oneHour)).isFalse();

        lastRunAgo("61 minutes");
        assertThat(sync.claimRun(code, oneHour)).isTrue();
    }

    @Test
    void ofTwoParallelClaimsOnlyOneWins() throws Exception {
        CountDownLatch start = new CountDownLatch(1);
        Callable<Boolean> claim = () -> {
            start.await();
            return sync.claimRun(code, SIX_HOURS);
        };
        ExecutorService pool = Executors.newFixedThreadPool(2);
        try {
            Future<Boolean> a = pool.submit(claim);
            Future<Boolean> b = pool.submit(claim);
            start.countDown();
            assertThat(List.of(a.get(), b.get())).containsExactlyInAnyOrder(true, false);
        } finally {
            pool.shutdownNow();
        }
    }

    @Test
    void runStatusIsStored() {
        sync.finishRun(code, RunStatus.PARTIAL);

        assertThat(jdbc.sql("SELECT last_run_status FROM catalog_sources WHERE code = :c").param("c", code)
            .query(String.class).single()).isEqualTo("partial");
    }

    // ---------- per-size quantities (data-model.md §5.3) ----------

    @Test
    void quantitiesAreStoredUpdatedAndDroppedByTheNextSuccessfulRun() {
        sync.apply(sourceId, complete(withSizes("A", new ProductSize("S", true, 2), new ProductSize("M", true))));
        assertThat(card("A").get("sizes").toString()).isEqualTo(
            "[{\"label\": \"S\", \"quantity\": 2, \"available\": true}, {\"label\": \"M\", \"available\": true}]");

        // the next run reads new counts: they replace the old ones
        sync.apply(sourceId, complete(withSizes("A", new ProductSize("S", true, 1), new ProductSize("M", true, 4))));
        assertThat(card("A").get("sizes").toString()).isEqualTo(
            "[{\"label\": \"S\", \"quantity\": 1, \"available\": true}, {\"label\": \"M\", \"quantity\": 4, \"available\": true}]");

        // a successful run without counts: the old counts are not kept
        sync.apply(sourceId, complete(withSizes("A", new ProductSize("S", true), new ProductSize("M", false))));
        assertThat(card("A").get("sizes").toString()).isEqualTo(
            "[{\"label\": \"S\", \"available\": true}, {\"label\": \"M\", \"available\": false}]");
    }

    @Test
    void anIncompleteRunWithoutTheItemNeitherChangesItsSizesNorHidesIt() {
        sync.apply(sourceId, complete(withSizes("A", new ProductSize("S", true, 2))));
        String before = card("A").get("sizes").toString();

        RunStatus status = sync.apply(sourceId, new ImportBatch(List.of(), false));

        assertThat(status).isEqualTo(RunStatus.PARTIAL);
        assertThat(card("A").get("sizes").toString()).isEqualTo(before);
        assertThat(card("A").get("status")).as("never marked sold out by a failed read").isEqualTo("published");
    }

    @Test
    void feedSendsAQuantityOnlyWhenItIsKnown() throws Exception {
        sync.apply(sourceId, complete(withSizes("A",
            new ProductSize("XS", true, 5), new ProductSize("S", true, 4), new ProductSize("M", true, 1),
            new ProductSize("L", true), new ProductSize("XL", true, 0), new ProductSize("XS/S", false))));
        String id = card("A").get("id").toString();

        String json = mvc.perform(get("/api/feed?limit=1000")).andExpect(status().isOk())
            .andReturn().getResponse().getContentAsString();

        assertThat(feedCard(json, id).get("sizes")).isEqualTo(List.of(
            Map.of("label", "XS", "available", true, "quantity", 5),
            Map.of("label", "S", "available", true, "quantity", 4),
            Map.of("label", "M", "available", true, "quantity", 1),
            Map.of("label", "L", "available", true),
            Map.of("label", "XL", "available", false, "quantity", 0),
            Map.of("label", "XS/S", "available", false)));
        assertThat(json).as("unknown is left out, never null").doesNotContain("\"quantity\":null");
    }

    static ImportedItem withSizes(String externalId, ProductSize... sizes) {
        ImportedItem base = item(externalId, 1000, true);
        return new ImportedItem(base.externalId(), base.brandName(), base.name(), base.priceUah(), base.photoUrl(),
            base.productUrl(), true, List.of(sizes), base.colors(), base.material(), base.description());
    }

    // ---------- GET /api/feed ----------

    @Test
    void importedCardIsInTheFeedWithItsDetailsAndSourceBrand() throws Exception {
        ImportedItem item = new ImportedItem("A", "Barricade", "Футболка сіра", 750,
            "https://cdn.example.com/a.jpg", "https://shop.example.com/a?id=1#top", true,
            List.of(new ProductSize("M", true), new ProductSize("L", false)),
            List.of(new ProductColor("сірий", "#9E9E9E"), new ProductColor("Пісочний", null)),
            "100% Бавовна", "Фасон: оверсайз");
        sync.apply(sourceId, complete(item));
        String id = card("A").get("id").toString();

        String json = mvc.perform(get("/api/feed?limit=1000")).andExpect(status().isOk())
            .andReturn().getResponse().getContentAsString();
        Map<String, Object> card = feedCard(json, id);

        assertThat(card).containsOnlyKeys("id", "name", "brandName", "priceUah", "photoUrl", "productUrl",
            "category", "gender", "brandStoreCities", "sizes", "colors", "material", "description", "publishedAt",
            // ADR-0036: the first import publishes it, so it is «Новинка».
            "firstPublishedAt", "isNew", "newUntil");
        assertThat(card.get("isNew")).isEqualTo(true);
        assertThat(card.get("category")).as("ADR-0019: «Футболка» in the name").isEqualTo("tops");
        assertThat(card.get("gender")).as("nothing says who it is for").isEqualTo("UNISEX");
        assertThat(card.get("brandName")).isEqualTo("Barricade");
        assertThat(card.get("priceUah")).isEqualTo(750);
        assertThat(card.get("photoUrl")).isEqualTo("https://cdn.example.com/a.jpg");
        assertThat(card.get("productUrl")).as("stored as given, no UTM").isEqualTo("https://shop.example.com/a?id=1#top");
        assertThat(card.get("sizes")).isEqualTo(List.of(
            Map.of("label", "M", "available", true), Map.of("label", "L", "available", false)));
        assertThat(JsonPath.<List<Object>>read(json, "$.items[?(@.id=='" + id + "')].colors[1].hex"))
            .containsExactly((Object) null);
        assertThat(card.get("material")).isEqualTo("100% Бавовна");
        assertThat(card.get("description")).isEqualTo("Фасон: оверсайз");
    }

    @Test
    void draftImportedCardsAreNotInTheFeed() throws Exception {
        sync.apply(sourceId, complete(item("A", 1000, false)));
        String id = card("A").get("id").toString();

        String json = mvc.perform(get("/api/feed?limit=1000")).andReturn().getResponse().getContentAsString();

        assertThat(JsonPath.<List<Object>>read(json, "$.items[?(@.id=='" + id + "')]")).isEmpty();
    }

    @Test
    void brandCardsInTheFeedHaveOnlyThePublicCardFields() throws Exception {
        MockHttpSession brand = brandWithName("Lileya");
        String created = mvc.perform(post("/api/brand/products").with(csrf()).session(brand)
                .contentType(MediaType.APPLICATION_JSON)
                .content("""
                    {"name":"Лляна сукня","priceUah":2400,"photoImageId":null,
                     "photoUrl":"https://cdn.brand-site.ua/dress.webp","productUrl":"https://brand-site.ua/dress"}
                    """))
            .andExpect(status().isCreated())
            .andReturn().getResponse().getContentAsString();
        String id = JsonPath.read(created, "$.id");
        // Publishing via the API is not built yet (US-31); the feed only needs a Published row.
        jdbc.sql("UPDATE products SET status = 'published', published_at = now() WHERE id = :id")
            .param("id", UUID.fromString(id)).update();

        String json = mvc.perform(get("/api/feed?limit=1000")).andExpect(status().isOk())
            .andReturn().getResponse().getContentAsString();

        // + isNew (ADR-0036; false: published by SQL, never by the first publication).
        assertThat(feedCard(json, id)).containsOnlyKeys("id", "name", "brandName", "priceUah", "photoUrl", "productUrl",
                "category", "gender", "brandStoreCities", "publishedAt", "isNew")
            .containsEntry("brandName", "Lileya")
            .containsEntry("gender", "WOMEN");
    }

    @Test
    void cardsOfOneBrandKeepTheirPublishedAtOrder() throws Exception {
        sync.apply(sourceId, complete(item("A", 1000, true), item("B", 1000, true)));
        setPublishedAt(sourceId, "A", "2100-01-02T00:00:00Z");
        setPublishedAt(sourceId, "B", "2100-01-01T00:00:00Z");
        String a = card("A").get("id").toString();
        String b = card("B").get("id").toString();

        assertThat(feedIds()).filteredOn(id -> id.equals(a) || id.equals(b)).containsExactly(b, a);
    }

    @Test
    void feedMixesBrandsAndSourcesRoundByRound() throws Exception {
        // Source 1 published three cards of «Brand X», source 2 later two cards of «Brand Y».
        sync.apply(sourceId, complete(item("X1", "Brand X"), item("X2", "Brand X"), item("X3", "Brand X")));
        UUID otherSource = sync.registerSource(code + "-2", "https://" + code + "-2.example.com");
        sync.apply(otherSource, complete(item("Y1", "Brand Y"), item("Y2", "Brand Y")));
        setPublishedAt(sourceId, "X1", "2100-01-01T00:00:00Z");
        setPublishedAt(sourceId, "X2", "2100-01-02T00:00:00Z");
        setPublishedAt(sourceId, "X3", "2100-01-03T00:00:00Z");
        setPublishedAt(otherSource, "Y1", "2100-01-04T00:00:00Z");
        setPublishedAt(otherSource, "Y2", "2100-01-05T00:00:00Z");
        Map<String, String> names = Map.of(
            id(sourceId, "X1"), "X1", id(sourceId, "X2"), "X2", id(sourceId, "X3"), "X3",
            id(otherSource, "Y1"), "Y1", id(otherSource, "Y2"), "Y2");

        List<String> order = feedIds().stream().filter(names::containsKey).map(names::get).toList();

        assertThat(order).hasSize(5);
        assertThat(order.subList(0, 2)).as("round 1: the first card of each brand").containsExactlyInAnyOrder("X1", "Y1");
        assertThat(order.subList(2, 4)).as("round 2, brands in the same order as in round 1")
            .containsExactly(order.get(0).replace('1', '2'), order.get(1).replace('1', '2'));
        assertThat(order.get(4)).isEqualTo("X3");
        assertThat(feedIds()).as("stable between requests").isEqualTo(feedIds());
    }

    // ---------- T-17 and schema checks ----------

    @Test
    void brandCabinetNeverListsImportedCards() throws Exception {
        sync.apply(sourceId, complete(item("A", 1000, true)));
        MockHttpSession brand = brandWithName("Cabinet Brand");

        mvc.perform(get("/api/brand/products").session(brand))
            .andExpect(status().isOk())
            .andExpect(content().json("[]"));
    }

    @Test
    void schemaRejectsACardWithTwoOwnersOrAnImportedCardWithoutPhotoUrl() throws Exception {
        sync.apply(sourceId, complete(item("A", 1000, true)));
        UUID brandId = registeredBrandId();

        assertThatThrownBy(() -> jdbc.sql("UPDATE products SET brand_id = :b WHERE source_id = :s")
                .param("b", brandId).param("s", sourceId).update())
            .as("products_one_owner").isInstanceOf(DataIntegrityViolationException.class);
        assertThatThrownBy(() -> jdbc.sql("UPDATE products SET external_id = NULL WHERE source_id = :s")
                .param("s", sourceId).update())
            .as("products_import_columns").isInstanceOf(DataIntegrityViolationException.class);
        assertThatThrownBy(() -> jdbc.sql("UPDATE products SET sizes = '{}'::jsonb WHERE source_id = :s")
                .param("s", sourceId).update())
            .as("products_sizes_array").isInstanceOf(DataIntegrityViolationException.class);
    }

    @Test
    void networkPartOfTheImportDoesNotExistInTests() {
        assertThat(context.getBeanNamesForType(CatalogImportJob.class)).isEmpty();
    }

    // ---------- helpers ----------

    static ImportBatch complete(ImportedItem... items) {
        return new ImportBatch(List.of(items), true);
    }

    // ---------- default-gender: a source that sells only one gender ----------

    @Test
    void aOneGenderSourceGivesEveryCardItsGenderStoredAndNew() {
        ImportedItem mens = new ImportedItem("M1", "Test Brand", "Сорочка чоловіча", 1000,
            "https://cdn.example.com/M1.jpg", "https://shop.example.com/M1", true, List.of(new ProductSize("M", true)),
            List.of(), null, null);
        run(crawl -> {
            crawl.store(item("A", 1000, true), pageOf("A"), null);
            crawl.store(mens, pageOf("M1"), null);
        });
        assertThat(card("A").get("gender")).isEqualTo("unisex");
        assertThat(card("M1").get("gender")).isEqualTo("men");

        // default-gender: women — the stored cards follow at once…
        assertThat(sync.useDefaultGender(code, ua.fulla.products.ProductGender.WOMEN)).isEqualTo(2);
        assertThat(card("A").get("gender")).isEqualTo("women");
        assertThat(card("M1").get("gender")).isEqualTo("women");
        // …and so do the cards of the next runs, whatever their texts say.
        run(crawl -> crawl.store(mens, pageOf("M1"), "2026-12-04"));
        assertThat(card("M1").get("gender")).isEqualTo("women");

        // Without it the texts decide again.
        sync.useDefaultGender(code, null);
        run(crawl -> crawl.store(mens, pageOf("M1"), "2026-12-05"));
        assertThat(card("M1").get("gender")).isEqualTo("men");
    }

    static ImportedItem item(String externalId, int price, boolean available) {
        return new ImportedItem(externalId, "Test Brand", "Товар " + externalId, price,
            "https://cdn.example.com/" + externalId + ".jpg", "https://shop.example.com/" + externalId, available,
            List.of(new ProductSize("M", available)), List.of(new ProductColor("чорний", "#1A1A1A")), null,
            "Опис " + externalId);
    }

    static ImportedItem item(String externalId, String brandName) {
        ImportedItem base = item(externalId, 1000, true);
        return new ImportedItem(base.externalId(), brandName, base.name(), base.priceUah(), base.photoUrl(),
            base.productUrl(), base.available(), base.sizes(), base.colors(), base.material(), base.description());
    }

    void setPublishedAt(UUID source, String externalId, String timestamp) {
        jdbc.sql("UPDATE products SET published_at = :t WHERE source_id = :s AND external_id = :e")
            .param("t", OffsetDateTime.parse(timestamp)).param("s", source).param("e", externalId).update();
    }

    String id(UUID source, String externalId) {
        return jdbc.sql("SELECT id FROM products WHERE source_id = :s AND external_id = :e")
            .param("s", source).param("e", externalId).query(UUID.class).single().toString();
    }

    List<String> feedIds() throws Exception {
        String json = mvc.perform(get("/api/feed?limit=1000")).andExpect(status().isOk())
            .andReturn().getResponse().getContentAsString();
        return JsonPath.read(json, "$.items[*].id");
    }

    List<Map<String, Object>> rows() {
        return jdbc.sql("SELECT * FROM products WHERE source_id = :s").param("s", sourceId).query().listOfRows();
    }

    Map<String, Object> card(String externalId) {
        return jdbc.sql("SELECT * FROM products WHERE source_id = :s AND external_id = :e")
            .param("s", sourceId).param("e", externalId).query().singleRow();
    }

    static Map<String, Object> feedCard(String json, String id) {
        List<Map<String, Object>> cards = JsonPath.read(json, "$.items[?(@.id=='" + id + "')]");
        assertThat(cards).hasSize(1);
        return cards.getFirst();
    }

    MockHttpSession brandWithName(String name) throws Exception {
        var result = mvc.perform(post("/api/brand/register").with(csrf())
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"email\":\"brand-" + UUID.randomUUID() + "@example.com\",\"password\":\"secret-123\",\"contactName\":\"Olena\",\"name\":\"Test Brand\",\"websiteUrl\":\"https://brand.example.com\"}"))
            .andExpect(status().isCreated())
            .andReturn();
        MockHttpSession session = (MockHttpSession) result.getRequest().getSession(false);
        mvc.perform(put("/api/brand/profile").with(csrf()).session(session)
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"name\":\"" + name + "\",\"logoImageId\":null,\"logoUrl\":null,\"consentGiven\":false}"))
            .andExpect(status().isOk());
        return session;
    }

    UUID registeredBrandId() throws Exception {
        String body = mvc.perform(post("/api/brand/register").with(csrf())
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"email\":\"brand-" + UUID.randomUUID() + "@example.com\",\"password\":\"secret-123\",\"contactName\":\"Olena\",\"name\":\"Test Brand\",\"websiteUrl\":\"https://brand.example.com\"}"))
            .andExpect(status().isCreated())
            .andReturn().getResponse().getContentAsString();
        return UUID.fromString(JsonPath.read(body, "$.brandId"));
    }

    OffsetDateTime publishedAt(String externalId) {
        return jdbc.sql("SELECT published_at FROM products WHERE source_id = :s AND external_id = :e")
            .param("s", sourceId).param("e", externalId).query(OffsetDateTime.class).optional().orElse(null);
    }
}
