package ua.fulla.catalogimport;

import java.time.Duration;
import java.time.Instant;
import java.util.Optional;
import java.util.UUID;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Repository;
import ua.fulla.common.Timestamps;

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

    /**
     * Where the source's walk over its catalogue stands (ADR-0014, addendum 2026-12-01). Empty for
     * a source that was never registered.
     */
    Optional<CrawlState> crawlState(String code) {
        return jdbc.sql("""
                SELECT id, crawl_cursor, crawl_pass_started_at, crawl_pass_completed_at, crawl_pass_clean,
                       listing_etag, listing_last_modified
                FROM catalog_sources WHERE code = :code
                """)
            .param("code", code)
            .query((rs, rowNum) -> new CrawlState(rs.getObject("id", UUID.class), rs.getString("crawl_cursor"),
                Timestamps.instant(rs, "crawl_pass_started_at"), Timestamps.instant(rs, "crawl_pass_completed_at"),
                rs.getBoolean("crawl_pass_clean"), rs.getString("listing_etag"), rs.getString("listing_last_modified")))
            .optional();
    }

    /** A new pass from the start of the catalogue; returns its start time (the database clock). */
    Instant startPass(String code) {
        return jdbc.sql("""
                UPDATE catalog_sources SET crawl_pass_started_at = now(), crawl_cursor = NULL, crawl_pass_clean = true
                WHERE code = :code
                RETURNING crawl_pass_started_at
                """)
            .param("code", code)
            .query((rs, rowNum) -> Timestamps.instant(rs, "crawl_pass_started_at"))
            .single();
    }

    /** The pass goes on next run from {@code cursor}; once a page failed it stays not clean. */
    void saveCursor(String code, String cursor, boolean clean) {
        jdbc.sql("""
                UPDATE catalog_sources SET crawl_cursor = :cursor, crawl_pass_clean = crawl_pass_clean AND :clean
                WHERE code = :code
                """)
            .param("cursor", cursor)
            .param("clean", clean)
            .param("code", code)
            .update();
    }

    /** The whole catalogue was walked: the next run starts a new pass (and reads changes first). */
    void completePass(String code) {
        jdbc.sql("""
                UPDATE catalog_sources SET crawl_cursor = NULL, crawl_pass_started_at = NULL,
                       crawl_pass_completed_at = now(), crawl_pass_clean = true
                WHERE code = :code
                """)
            .param("code", code)
            .update();
    }

    /** The listing's {@code ETag} / {@code Last-Modified} for the next conditional request. */
    void saveListingValidators(String code, String etag, String lastModified) {
        jdbc.sql("UPDATE catalog_sources SET listing_etag = :etag, listing_last_modified = :lastModified WHERE code = :code")
            .param("etag", etag == null || etag.length() > 300 ? null : etag)
            .param("lastModified", lastModified == null || lastModified.length() > 100 ? null : lastModified)
            .param("code", code)
            .update();
    }

    /** Dev only, {@code npm run import:reset}: the source's walk starts again from scratch. */
    void resetCrawl(String code) {
        jdbc.sql("""
                UPDATE catalog_sources SET crawl_cursor = NULL, crawl_pass_started_at = NULL,
                       crawl_pass_completed_at = NULL, crawl_pass_clean = true, listing_etag = NULL,
                       listing_last_modified = NULL, last_run_at = NULL
                WHERE code = :code
                """)
            .param("code", code)
            .update();
    }

    /** Dev only, {@code npm run import:now}: the source is due at once (its walk is kept). */
    void makeDue(String code) {
        jdbc.sql("UPDATE catalog_sources SET last_run_at = NULL WHERE code = :code")
            .param("code", code)
            .update();
    }

    /** The last run of a source as text for the dev status table: «2026-12-01 17:38» and its status. */
    record LastRun(String at, String status) {}

    LastRun lastRun(String code) {
        return jdbc.sql("""
                SELECT to_char(last_run_at AT TIME ZONE 'Europe/Kyiv', 'YYYY-MM-DD HH24:MI') AS at,
                       COALESCE(last_run_status, '—') AS status
                FROM catalog_sources WHERE code = :code
                """)
            .param("code", code)
            .query((rs, rowNum) -> new LastRun(rs.getString("at") == null ? "—" : rs.getString("at"),
                rs.getString("status")))
            .optional()
            .orElse(new LastRun("—", "—"));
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

    /** The stored logo picture of the source (downloaded by the import), or null. */
    UUID logoImageId(String code) {
        return jdbc.sql("SELECT logo_image_id FROM catalog_sources WHERE code = :code")
            .param("code", code)
            .query((rs, rowNum) -> rs.getObject("logo_image_id", UUID.class))
            .optional().orElse(null);
    }

    /** The downloaded logo in {@code images} and the background it reads on (null = the config's). */
    void saveLogoImage(String code, UUID imageId, String background) {
        jdbc.sql("""
                UPDATE catalog_sources SET logo_image_id = :imageId, logo_image_background = :background
                WHERE code = :code
                """)
            .param("imageId", imageId)
            .param("background", background)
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
