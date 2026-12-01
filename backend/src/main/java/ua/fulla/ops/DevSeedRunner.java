package ua.fulla.ops;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.boot.ApplicationArguments;
import org.springframework.boot.ApplicationRunner;
import org.springframework.context.annotation.Profile;
import org.springframework.stereotype.Component;

/**
 * Profile {@code dev} only (ADR-0022): at every start, creates the demo brands of
 * {@code resources/dev-seed/} that the local database doesn't have yet. {@code prod}, {@code ops}
 * and tests never get this bean. A failing seed is logged and doesn't stop the app.
 */
@Component
@Profile("dev")
class DevSeedRunner implements ApplicationRunner {

    private static final Logger log = LoggerFactory.getLogger(DevSeedRunner.class);

    private final DemoBrandSeeder seeder;

    DevSeedRunner(DemoBrandSeeder seeder) {
        this.seeder = seeder;
    }

    @Override
    public void run(ApplicationArguments args) {
        try {
            DemoBrandFixture bevza = DemoBrandFixture.load(DemoBrandFixture.BEVZA);
            DemoBrandSeeder.Outcome outcome = seeder.seed(bevza);
            log.info("Demo brand {}: {}", bevza.profile().name(),
                outcome == DemoBrandSeeder.Outcome.CREATED
                    ? "created with " + bevza.products().size() + " cards" : "already present, left as it is");
        } catch (RuntimeException e) {
            log.error("Demo brand seed failed; the app runs without it", e);
        }
    }
}
