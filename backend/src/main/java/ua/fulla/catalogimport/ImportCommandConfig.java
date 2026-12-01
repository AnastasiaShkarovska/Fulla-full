package ua.fulla.catalogimport;

import java.io.PrintStream;
import java.nio.charset.StandardCharsets;
import java.util.List;
import java.util.Locale;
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
 * started by {@code npm run import:now} / {@code npm run import:reset}, never by the app:
 * <ul>
 *   <li>{@code now}: the chosen sources (all by default) are due at once and run one run each
 *       right here — their pass goes on where it stopped;</li>
 *   <li>{@code reset}: their walk starts from scratch (no cursor, no finished pass, no HTTP
 *       validators, every page's lastmod forgotten, so every page is read again), then one run
 *       each. Nothing is deleted; cards no longer on the site are hidden at the end of the pass.</li>
 * </ul>
 * The run is the normal one ({@link CatalogImportJob#runSource}): the same budget and politeness.
 * The database gate still holds, so a running {@code npm run dev} never runs the same source at
 * the same time.
 */
@Configuration
@Profile("import-command")
class ImportCommandConfig {

    @Bean
    @Order(Ordered.HIGHEST_PRECEDENCE)
    ApplicationRunner importCommandRunner(CatalogImportJob job, CatalogSourceRepository sources,
            ProductService products, ConfigurableApplicationContext context,
            @Value("${fulla.import-command.mode:now}") String mode,
            @Value("${fulla.import-command.sources:}") List<String> only) {
        return args -> {
            PrintStream out = new PrintStream(System.out, true, StandardCharsets.UTF_8);
            boolean reset = "reset".equals(mode.toLowerCase(Locale.ROOT));
            for (CatalogImporter importer : job.importers()) {
                String code = importer.code();
                if (!only.isEmpty() && !only.contains(code)) {
                    continue;
                }
                if (reset) {
                    sources.findId(code).ifPresent(id -> {
                        sources.resetCrawl(code);
                        products.forgetImportedLastmods(id);
                    });
                    out.println("[import] " + code + ": обхід скинуто, читаю з початку");
                } else {
                    sources.makeDue(code);
                }
                long started = System.nanoTime();
                RunStatus status = job.runSource(importer);
                CrawlState state = sources.crawlState(code).orElseThrow();
                out.printf("[import] %s: %s за %d с; %s%n", code, status == null ? "пропущено" : status.column(),
                    (System.nanoTime() - started) / 1_000_000_000L,
                    state.passInProgress() ? "прохід триває (курсор " + state.cursor() + ")" : "прохід завершено");
            }
            System.exit(SpringApplication.exit(context, () -> 0));
        };
    }
}
