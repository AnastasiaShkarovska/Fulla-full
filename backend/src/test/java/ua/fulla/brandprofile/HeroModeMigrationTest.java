package ua.fulla.brandprofile;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import io.zonky.test.db.postgres.embedded.EmbeddedPostgres;
import java.util.Arrays;
import java.util.Comparator;
import java.util.UUID;
import javax.sql.DataSource;
import org.flywaydb.core.Flyway;
import org.flywaydb.core.api.MigrationInfo;
import org.flywaydb.core.api.MigrationVersion;
import org.junit.jupiter.api.Test;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.jdbc.core.simple.JdbcClient;

/**
 * Migration V20261231_1300 (ADR-0032) on a fresh database: a brand that already had a hero photo
 * becomes WIDE (the old "one photo over the whole slide"), the others AUTO; the new CHECKs allow
 * https:// and /api/images/<uuid> for both photos and only the three modes.
 */
class HeroModeMigrationTest {

    private static final MigrationVersion HERO_MODES = MigrationVersion.fromVersion("20261231.1300");

    @Test
    void storedPhotosBecomeWideAndTheChecksHold() throws Exception {
        try (EmbeddedPostgres postgres = EmbeddedPostgres.builder().start()) {
            DataSource dataSource = postgres.getPostgresDatabase();
            MigrationVersion before = Arrays.stream(flyway(dataSource).load().info().all())
                .map(MigrationInfo::getVersion)
                .filter(version -> version.compareTo(HERO_MODES) < 0)
                .max(Comparator.naturalOrder())
                .orElseThrow();
            flyway(dataSource).target(before).load().migrate();
            JdbcClient jdbc = JdbcClient.create(dataSource);
            UUID withPhoto = brand(jdbc, "With photo", "https://cdn.example.com/hero.jpg");
            UUID withoutPhoto = brand(jdbc, "Without photo", null);

            flyway(dataSource).load().migrate();

            assertThat(mode(jdbc, withPhoto)).isEqualTo("WIDE");
            assertThat(mode(jdbc, withoutPhoto)).isEqualTo("AUTO");

            String upload = "/api/images/" + UUID.randomUUID();
            jdbc.sql("UPDATE brand_profiles SET hero_mode = 'PAIR', hero_photo_url = :a, hero_photo_url_2 = :b "
                    + "WHERE brand_id = :id")
                .param("a", upload).param("b", "https://cdn.example.com/b.jpg").param("id", withoutPhoto).update();
            assertThat(mode(jdbc, withoutPhoto)).isEqualTo("PAIR");

            for (String bad : new String[] {"http://cdn.example.com/a.jpg", "/api/images/x", "/api/images/"
                    + UUID.randomUUID().toString().toUpperCase()}) {
                assertThatThrownBy(() -> jdbc.sql("UPDATE brand_profiles SET hero_photo_url_2 = :url WHERE brand_id = :id")
                        .param("url", bad).param("id", withoutPhoto).update())
                    .isInstanceOf(DataIntegrityViolationException.class);
                assertThatThrownBy(() -> jdbc.sql("UPDATE brand_profiles SET hero_photo_url = :url WHERE brand_id = :id")
                        .param("url", bad).param("id", withoutPhoto).update())
                    .isInstanceOf(DataIntegrityViolationException.class);
            }
            assertThatThrownBy(() -> jdbc.sql("UPDATE brand_profiles SET hero_mode = 'BIG' WHERE brand_id = :id")
                    .param("id", withoutPhoto).update())
                .isInstanceOf(DataIntegrityViolationException.class);
        }
    }

    private static org.flywaydb.core.api.configuration.FluentConfiguration flyway(DataSource dataSource) {
        return Flyway.configure().dataSource(dataSource).locations("classpath:db/migration");
    }

    private static UUID brand(JdbcClient jdbc, String name, String heroPhotoUrl) {
        UUID id = jdbc.sql("INSERT INTO brand_accounts (email, password_hash) VALUES (:email, 'x') RETURNING id")
            .param("email", "brand-" + UUID.randomUUID() + "@example.com").query(UUID.class).single();
        jdbc.sql("INSERT INTO brand_profiles (brand_id, name, hero_photo_url) VALUES (:id, :name, :hero)")
            .param("id", id).param("name", name).param("hero", heroPhotoUrl).update();
        return id;
    }

    private static String mode(JdbcClient jdbc, UUID id) {
        return jdbc.sql("SELECT hero_mode FROM brand_profiles WHERE brand_id = :id").param("id", id)
            .query(String.class).single();
    }
}
