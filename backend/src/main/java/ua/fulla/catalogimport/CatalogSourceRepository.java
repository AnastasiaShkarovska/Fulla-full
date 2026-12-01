package ua.fulla.catalogimport;

import java.time.Duration;
import java.util.Optional;
import java.util.UUID;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Repository;

/** SQL for {@code catalog_sources} and {@code source_brands} (data-model.md §5.1, §5.2). */
@Repository
class CatalogSourceRepository {

    private final JdbcClient jdbc;

    CatalogSourceRepository(JdbcClient jdbc) {
        this.jdbc = jdbc;
    }

    /**
     * Inserted on first start, not by the migration. An existing row keeps its URL and run data;
     * only {@code marketplace_name} follows the importer (ADR-0020), so a change in code applies
     * on the next start.
     */
    UUID registerSource(String code, String baseUrl, String marketplaceName) {
        jdbc.sql("""
                INSERT INTO catalog_sources (code, base_url, marketplace_name)
                VALUES (:code, :baseUrl, :marketplaceName)
                ON CONFLICT (code) DO UPDATE SET marketplace_name = EXCLUDED.marketplace_name
                """)
            .param("code", code)
            .param("baseUrl", baseUrl)
            .param("marketplaceName", marketplaceName)
            .update();
        return jdbc.sql("SELECT id FROM catalog_sources WHERE code = :code")
            .param("code", code)
            .query(UUID.class)
            .single();
    }

    /**
     * T-18: at most one run per source per {@code minInterval}, also across restarts. A
     * conditional update, not check-then-act: of two parallel claims only one gets the row.
     * The interval is bound as whole seconds (PostgreSQL JDBC has no {@code Duration} type).
     */
    boolean claimRun(String code, Duration minInterval) {
        return jdbc.sql("""
                UPDATE catalog_sources SET last_run_at = now()
                WHERE code = :code
                  AND (last_run_at IS NULL OR last_run_at < now() - :intervalSeconds * interval '1 second')
                """)
            .param("code", code)
            .param("intervalSeconds", minInterval.toSeconds())
            .update() == 1;
    }

    /** The source's ID, or empty when it has never been registered (no import has started yet). */
    Optional<UUID> findId(String code) {
        return jdbc.sql("SELECT id FROM catalog_sources WHERE code = :code")
            .param("code", code)
            .query(UUID.class)
            .optional();
    }

    void finishRun(String code, RunStatus status) {
        jdbc.sql("UPDATE catalog_sources SET last_run_status = :status WHERE code = :code")
            .param("status", status.column())
            .param("code", code)
            .update();
    }

    void saveLogo(String code, String logoUrl) {
        jdbc.sql("UPDATE catalog_sources SET logo_url = :logoUrl WHERE code = :code")
            .param("logoUrl", logoUrl)
            .param("code", code)
            .update();
    }

    /** {@code logo-background} of the source's config entry ('light', 'dark' or '#rrggbb', ADR-0015). */
    void saveLogoBackground(String code, String logoBackground) {
        jdbc.sql("UPDATE catalog_sources SET logo_background = :background WHERE code = :code")
            .param("background", logoBackground)
            .param("code", code)
            .update();
    }

    /** The ID of the account-less brand with this name in this source; created on first use. */
    UUID sourceBrandId(UUID sourceId, String name) {
        jdbc.sql("""
                INSERT INTO source_brands (source_id, name) VALUES (:sourceId, :name)
                ON CONFLICT (source_id, name) DO NOTHING
                """)
            .param("sourceId", sourceId)
            .param("name", name)
            .update();
        return jdbc.sql("SELECT id FROM source_brands WHERE source_id = :sourceId AND name = :name")
            .param("sourceId", sourceId)
            .param("name", name)
            .query(UUID.class)
            .single();
    }
}
