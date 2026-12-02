package ua.fulla.buyer;

import static org.assertj.core.api.Assertions.assertThat;

import io.zonky.test.db.postgres.embedded.EmbeddedPostgres;
import java.time.LocalDate;
import java.util.Arrays;
import java.util.Comparator;
import java.util.List;
import java.util.Map;
import javax.sql.DataSource;
import org.flywaydb.core.Flyway;
import org.flywaydb.core.api.MigrationInfo;
import org.flywaydb.core.api.MigrationVersion;
import org.junit.jupiter.api.Test;
import org.springframework.jdbc.core.simple.JdbcClient;

/**
 * Migration V20261216_1400 (ADR-0027) on a fresh database: the schema is built up to the version
 * before it, buyers with and without a birth year are stored, then the migration runs. A year
 * becomes the 1st of January of that year; no year stays NULL; the old column is gone.
 */
class BirthDateMigrationTest {

    private static final MigrationVersion BIRTH_DATE = MigrationVersion.fromVersion("20261216.1400");

    @Test
    void birthYearsBecomeTheFirstOfJanuary() throws Exception {
        try (EmbeddedPostgres postgres = EmbeddedPostgres.builder().start()) {
            DataSource dataSource = postgres.getPostgresDatabase();
            // The last migration before the date of birth, whichever it is: every earlier one runs.
            MigrationVersion before = Arrays.stream(flyway(dataSource).load().info().all())
                .map(MigrationInfo::getVersion)
                .filter(version -> version.compareTo(BIRTH_DATE) < 0)
                .max(Comparator.naturalOrder())
                .orElseThrow();
            flyway(dataSource).target(before).load().migrate();
            JdbcClient jdbc = JdbcClient.create(dataSource);
            insert(jdbc, "with-year@example.com", 1990);
            insert(jdbc, "old@example.com", 1926);
            insert(jdbc, "no-year@example.com", null);

            flyway(dataSource).load().migrate();

            Map<String, LocalDate> dates = new java.util.HashMap<>();
            jdbc.sql("SELECT email, birth_date FROM buyer_accounts").query((rs, row) -> {
                dates.put(rs.getString("email"), rs.getObject("birth_date", LocalDate.class));
                return null;
            }).list();
            assertThat(dates).containsEntry("with-year@example.com", LocalDate.of(1990, 1, 1))
                .containsEntry("old@example.com", LocalDate.of(1926, 1, 1))
                .containsEntry("no-year@example.com", null);
            List<String> columns = jdbc.sql("""
                    SELECT column_name FROM information_schema.columns WHERE table_name = 'buyer_accounts'
                    """).query(String.class).list();
            assertThat(columns).contains("birth_date").doesNotContain("birth_year");
        }
    }

    private static org.flywaydb.core.api.configuration.FluentConfiguration flyway(DataSource dataSource) {
        return Flyway.configure().dataSource(dataSource).locations("classpath:db/migration");
    }

    private static void insert(JdbcClient jdbc, String email, Integer birthYear) {
        jdbc.sql("""
                INSERT INTO buyer_accounts (email, password_hash, display_name, birth_year)
                VALUES (:email, 'x', 'Тест', :birthYear)
                """)
            .param("email", email)
            .param("birthYear", birthYear, java.sql.Types.SMALLINT)
            .update();
    }
}
