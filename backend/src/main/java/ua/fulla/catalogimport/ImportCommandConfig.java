package ua.fulla.catalogimport;

import java.io.PrintStream;
import java.nio.charset.StandardCharsets;
import java.time.Duration;
import java.util.ArrayList;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.boot.ApplicationRunner;
import org.springframework.boot.SpringApplication;
import org.springframework.context.ConfigurableApplicationContext;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.context.annotation.Profile;
import org.springframework.core.Ordered;
import org.springframework.core.annotation.Order;
import ua.fulla.products.ProductService;

/**
 * The dev import commands (ADR-0014), profile {@code import-command} together with {@code dev},
 * started by {@code npm run import:now} / {@code import:reset} / {@code import:full}, never by the
 * app:
 * <ul>
 *   <li>{@code now}: the chosen sources (all by default) are due at once and run one run each
 *       right here — their pass goes on where it stopped;</li>
 *   <li>{@code reset}: their walk starts from scratch (no cursor, no finished pass, no HTTP
 *       validators, every page's lastmod forgotten, so every page is read again), then one run
 *       each. Nothing is deleted; cards no longer on the site are hidden at the end of the pass;</li>
 *   <li>{@code full}: like {@code reset}, then runs follow one another until the pass over the
 *       whole catalogue is done — the sources side by side (each is its own host), each source's
 *       runs one after another. A run that stops (403/429, an unreachable site) ends that
 *       source; its cursor stays for the next command or {@code npm run dev}. A table of the
 *       Published cards per source at the end;</li>
 *   <li>{@code continue}: like {@code full}, but each source goes on from its saved cursor
 *       instead of starting again;</li>
 *   <li>{@code status}: a table of every source — Published cards, last run, the pass — read from
 *       the database only, no request to any site.</li>
 * </ul>
 * Every command keeps the cap of {@code fulla.import.max-products-per-source} Published cards per
 * source (300; ADR-0014, addendum 2026-12-02): {@code full} and {@code continue} end a source's
 * runs once it is full. {@code --fulla.import.max-products-per-source=0} reads whole catalogues;
 * a source in {@code max-products-per-source-overrides} has its own cap (vsisvoi: 0 = none).
 * Every run is the normal one ({@link CatalogImportJob#runSource}): the same budget, robots.txt,
 * ≥ 2 s between requests to a host, and the database gate — a source's runs start at least
 * {@code continue-interval} (never below 10 min) apart, so {@code full} waits for it between
 * them, and a running {@code npm run dev} never runs the same source at the same time.
 */
@Configuration
@Profile("import-command")
class ImportCommandConfig {

    /** How often {@code full} asks again whether a source's next run is due. */
    static final Duration WAIT_STEP = Duration.ofSeconds(30);

    @Bean
    @Order(Ordered.HIGHEST_PRECEDENCE)
    ApplicationRunner importCommandRunner(CatalogImportJob job, CatalogSourceRepository sources,
            ProductService products, ImportProperties properties, ConfigurableApplicationContext context,
            @Value("${fulla.import-command.mode:now}") String mode,
            @Value("${fulla.import-command.sources:}") List<String> only) {
        return args -> {
            PrintStream out = new PrintStream(System.out, true, StandardCharsets.UTF_8);
            String chosen = mode.toLowerCase(Locale.ROOT);
            out.println("[import] " + capText(properties.maxProductsPerSource()));
            properties.maxProductsPerSourceOverrides().forEach((code, cap) ->
                out.println("[import]   " + code + ": " + capText(cap)));
            List<CatalogImporter> importers = job.importers().stream()
                .filter(importer -> only.isEmpty() || only.contains(importer.code()))
                .toList();
            if ("status".equals(chosen)) {
                printStatus(sources, products, importers, out);
            } else if ("full".equals(chosen) || "continue".equals(chosen)) {
                runFull(job, sources, products, importers, out, "full".equals(chosen));
            } else {
                boolean reset = "reset".equals(chosen);
                for (CatalogImporter importer : importers) {
                    String code = importer.code();
                    if (reset) {
                        reset(sources, products, code, out);
                    } else {
                        sources.makeDue(code);
                    }
                    long started = System.nanoTime();
                    RunStatus status = job.runSource(importer);
                    out.printf("[import] %s: %s за %d с; %s%n", code, describe(status),
                        (System.nanoTime() - started) / 1_000_000_000L, passText(sources, code));
                }
            }
            System.exit(SpringApplication.exit(context, () -> 0));
        };
    }

    private static void reset(CatalogSourceRepository sources, ProductService products, String code,
            PrintStream out) {
        sources.findId(code).ifPresent(id -> {
            sources.resetCrawl(code);
            products.forgetImportedLastmods(id);
        });
        out.println("[import] " + code + ": обхід скинуто, читаю з початку");
    }

    /** {@code full}: reset, then each source's runs until its pass is done; sources side by side. */
    private static void runFull(CatalogImportJob job, CatalogSourceRepository sources, ProductService products,
            List<CatalogImporter> importers, PrintStream out, boolean fromScratch) throws Exception {
        Map<String, String> results = new ConcurrentHashMap<>();
        ExecutorService pool = Executors.newFixedThreadPool(Math.max(1, importers.size()));
        try {
            List<Future<?>> running = new ArrayList<>();
            for (CatalogImporter importer : importers) {
                running.add(pool.submit(() -> {
                    results.put(importer.code(),
                        runUntilPassDone(job, sources, products, importer, out, fromScratch));
                    return null;
                }));
            }
            for (Future<?> future : running) {
                future.get();
            }
        } finally {
            pool.shutdown();
        }
        out.println();
        out.printf("[import] %-12s %10s  %s%n", "джерело", "картки", "результат");
        for (CatalogImporter importer : importers) {
            String code = importer.code();
            int cards = sources.findId(code).map(products::countPublishedImported).orElse(0);
            out.printf("[import] %-12s %10d  %s%n", code, cards, results.getOrDefault(code, "—"));
        }
    }

    /** One source of {@code full}: its runs one after another until its pass over the catalogue is done. */
    private static String runUntilPassDone(CatalogImportJob job, CatalogSourceRepository sources,
            ProductService products, CatalogImporter importer, PrintStream out, boolean fromScratch) {
        String code = importer.code();
        try {
            if (fromScratch) {
                reset(sources, products, code, out);
            }
            sources.makeDue(code);
            int runs = 0;
            while (true) {
                long started = System.nanoTime();
                RunStatus status = job.runSource(importer);
                if (status == null) {
                    // Not due yet: the previous run started less than continue-interval ago.
                    Thread.sleep(WAIT_STEP.toMillis());
                    continue;
                }
                runs++;
                int cards = sources.findId(code).map(products::countPublishedImported).orElse(0);
                out.printf("[import] %s: прогін %d — %s за %d с, карток %d; %s%n", code, runs, describe(status),
                    (System.nanoTime() - started) / 1_000_000_000L, cards, passText(sources, code));
                if (status == RunStatus.FAILED || status == RunStatus.SKIPPED) {
                    return "зупинено (" + describe(status) + ") після " + runs + " прогонів; курсор збережено";
                }
                if (!sources.crawlState(code).orElseThrow().passInProgress()) {
                    return "прохід завершено за " + runs + " прогонів";
                }
            }
        } catch (InterruptedException e) {
            Thread.currentThread().interrupt();
            return "перервано";
        } catch (RuntimeException e) {
            out.println("[import] " + code + ": помилка — " + e.getMessage());
            return "помилка: " + e.getMessage();
        }
    }

    /**
     * {@code status}: where every source stands, from the database only (no request to any
     * site): Published cards, the pass (going on with its cursor, or done) and the last run.
     */
    private static void printStatus(CatalogSourceRepository sources, ProductService products,
            List<CatalogImporter> importers, PrintStream out) {
        out.printf("[import] %-12s %8s  %-16s  %-10s  %s%n", "джерело", "картки", "останній прогін", "статус",
            "прохід");
        for (CatalogImporter importer : importers) {
            String code = importer.code();
            var run = sources.lastRun(code);
            int cards = sources.findId(code).map(products::countPublishedImported).orElse(0);
            out.printf("[import] %-12s %8d  %-16s  %-10s  %s%n", code, cards, run.at(), run.status(),
                sources.findId(code).isPresent() ? passText(sources, code) : "ще не запускався");
        }
    }

    /** The cap per source (ADR-0014, addendum 2026-12-02) as the commands print it. */
    static String capText(int cap) {
        return cap == 0
            ? "ліміт карток на джерело: немає (увесь каталог)"
            : "ліміт карток на джерело: " + cap + " (без ліміту: --fulla.import.max-products-per-source=0)";
    }

    private static String describe(RunStatus status) {
        return status == null ? "пропущено" : status.column();
    }

    private static String passText(CatalogSourceRepository sources, String code) {
        CrawlState state = sources.crawlState(code).orElseThrow();
        return state.passInProgress() ? "прохід триває (курсор " + state.cursor() + ")" : "прохід завершено";
    }
}
