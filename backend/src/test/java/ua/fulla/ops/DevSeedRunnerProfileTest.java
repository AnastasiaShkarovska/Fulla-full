package ua.fulla.ops;

import static io.zonky.test.db.AutoConfigureEmbeddedDatabase.DatabaseProvider.ZONKY;
import static org.assertj.core.api.Assertions.assertThat;

import io.zonky.test.db.AutoConfigureEmbeddedDatabase;
import org.junit.jupiter.api.Nested;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.context.runner.ApplicationContextRunner;
import org.springframework.context.ApplicationContext;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.test.context.ActiveProfiles;

/** ADR-0022: the demo seed runs at start with profile dev only. */
class DevSeedRunnerProfileTest {

    /** The runner bean alone, with a seeder that is never called (no ApplicationRunner runs here). */
    private final ApplicationContextRunner runner = new ApplicationContextRunner()
        .withBean(DemoBrandSeeder.class, () -> new DemoBrandSeeder(null, null, null))
        .withUserConfiguration(DevSeedRunner.class);

    @Test
    void presentWithProfileDev() {
        runner.withPropertyValues("spring.profiles.active=dev")
            .run(context -> assertThat(context).hasSingleBean(DevSeedRunner.class));
    }

    @Test
    void absentWithProfilesProdAndOps() {
        runner.withPropertyValues("spring.profiles.active=prod")
            .run(context -> assertThat(context).doesNotHaveBean(DevSeedRunner.class));
        runner.withPropertyValues("spring.profiles.active=ops")
            .run(context -> assertThat(context).doesNotHaveBean(DevSeedRunner.class));
    }

    /** The whole app started with profile prod: no runner, and the database stays without the demo brand. */
    @Nested
    // prod refuses to start without the key that encrypts brand payment keys (ADR-0033)
    @SpringBootTest(properties = "fulla.secrets.key=AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA=")
    @ActiveProfiles("prod")
    @AutoConfigureEmbeddedDatabase(provider = ZONKY)
    class WholeAppWithProfileProd {

        @Autowired
        ApplicationContext context;

        @Autowired
        JdbcClient jdbc;

        @Test
        void startsWithoutTheSeed() {
            assertThat(context.getBeansOfType(DevSeedRunner.class)).isEmpty();
            assertThat(jdbc.sql("SELECT count(*) FROM brand_accounts WHERE email = 'demo-bevza@example.com'")
                .query(Long.class).single()).isZero();
        }
    }
}
