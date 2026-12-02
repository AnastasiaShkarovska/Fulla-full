package ua.fulla.catalogimport;

import java.sql.ResultSet;
import java.sql.SQLException;
import java.time.Duration;
import java.util.List;
import java.util.Optional;
import java.util.UUID;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Repository;
import ua.fulla.common.Timestamps;

/** SQL for {@code brand_imports} (ADR-0017). The brand ID always comes from the session or the scheduler. */
@Repository
class BrandImportRepository {

    private final JdbcClient jdbc;

    BrandImportRepository(JdbcClient jdbc) {
        this.jdbc = jdbc;
    }

    Optional<BrandImportState> find(UUID brandId) {
        return jdbc.sql("SELECT * FROM brand_imports WHERE brand_id = :brandId")
            .param("brandId", brandId)
            .query(BrandImportRepository::mapRow)
            .optional();
    }

    /**
     * Starts a run, at most one per {@code minInterval} and never next to a running one (a run
     * older than {@code staleAfter} counts as interrupted). A conditional {@code UPDATE}, as in
     * ADR-0009: of two parallel requests only one gets the row. False = not started.
     *
     * <p>The method and the counts of the last run stay (every finish writes them all): a feed
     * that answers {@code 304 Not Modified} keeps the report of the import it did not repeat
     * (ADR-0017, addendum 2026-12-02 (4)).
     */
    boolean claim(UUID brandId, Duration minInterval, Duration staleAfter) {
        jdbc.sql("INSERT INTO brand_imports (brand_id) VALUES (:brandId) ON CONFLICT (brand_id) DO NOTHING")
            .param("brandId", brandId)
            .update();
        return jdbc.sql("""
                UPDATE brand_imports SET status = 'running', started_at = now(), finished_at = NULL,
                    error_code = NULL, updated_at = now()
                WHERE brand_id = :brandId
                  AND (started_at IS NULL OR started_at < now() - :minSeconds * interval '1 second')
                  AND (status <> 'running' OR started_at < now() - :staleSeconds * interval '1 second')
                """)
            .param("brandId", brandId)
            .param("minSeconds", minInterval.toSeconds())
            .param("staleSeconds", staleAfter.toSeconds())
            .update() == 1;
    }

    void finish(UUID brandId, boolean done, String method, BrandImportState.Counts counts, String errorCode) {
        jdbc.sql("""
                UPDATE brand_imports SET status = :status, method = CAST(:method AS varchar), finished_at = now(),
                    last_success_at = CASE WHEN :done THEN now() ELSE last_success_at END,
                    found_count = :found, created_count = :created, updated_count = :updated,
                    skipped_count = :skipped, hidden_count = :hidden,
                    total_count = :total, imported_count = :imported, skipped_not_clothing = :notClothing,
                    skipped_sold_out = :soldOut, skipped_not_uah = :notUah, skipped_no_photo = :noPhoto,
                    skipped_other = :other,
                    error_code = CAST(:errorCode AS varchar), feed_not_modified = false, updated_at = now()
                WHERE brand_id = :brandId
                """)
            .param("status", done ? "done" : "failed")
            .param("done", done)
            .param("method", method)
            .param("found", counts.found())
            .param("created", counts.created())
            .param("updated", counts.updated())
            .param("skipped", counts.skipped())
            .param("hidden", counts.hidden())
            .param("total", counts.total())
            .param("imported", counts.imported())
            .param("notClothing", counts.skips().notClothing())
            .param("soldOut", counts.skips().soldOut())
            .param("notUah", counts.skips().notUah())
            .param("noPhoto", counts.skips().noPhoto())
            .param("other", counts.skips().other())
            .param("errorCode", errorCode)
            .param("brandId", brandId)
            .update();
    }

    /**
     * A successful run that downloaded the brand's feed ({@code feedUrl}) and imported it: its
     * validators for the next conditional request and the download time. {@code feedUrl} null =
     * the run read no feed (Shopify, sitemap): the old validators go (ADR-0017, addendum
     * 2026-12-02 (4)).
     */
    void saveFeedFetch(UUID brandId, String feedUrl, FeedValidators validators) {
        FeedValidators kept = feedUrl == null ? FeedValidators.NONE : validators;
        jdbc.sql("""
                UPDATE brand_imports SET feed_validated_url = CAST(:url AS varchar),
                    feed_etag = CAST(:etag AS varchar), feed_last_modified = CAST(:lastModified AS varchar),
                    feed_fetched_at = CASE WHEN CAST(:url AS varchar) IS NULL THEN NULL ELSE now() END
                WHERE brand_id = :brandId
                """)
            .param("url", feedUrl)
            .param("etag", kept.etag())
            .param("lastModified", kept.lastModified())
            .param("brandId", brandId)
            .update();
    }

    /**
     * The feed answered {@code 304 Not Modified} (ADR-0017, addendum 2026-12-02 (4)): nothing was
     * read or re-imported. The run is done and counts as a successful sync («Оновлено …»); the
     * method and the report of the last import stay as they are, the validators too.
     */
    void finishNotModified(UUID brandId) {
        jdbc.sql("""
                UPDATE brand_imports SET status = 'done', finished_at = now(), last_success_at = now(),
                    error_code = NULL, feed_not_modified = true, updated_at = now()
                WHERE brand_id = :brandId
                """)
            .param("brandId", brandId)
            .update();
    }

    /**
     * The logo of the brand's site found by the last successful import (ADR-0015); null when
     * none was found. The row exists: every import claims it first.
     */
    void saveSiteLogo(UUID brandId, String siteLogoUrl) {
        jdbc.sql("UPDATE brand_imports SET site_logo_url = CAST(:url AS varchar) WHERE brand_id = :brandId")
            .param("url", siteLogoUrl)
            .param("brandId", brandId)
            .update();
    }

    /** The stored logo picture of the brand's site (downloaded by the import), or null. */
    UUID siteLogoImageId(UUID brandId) {
        return jdbc.sql("SELECT site_logo_image_id FROM brand_imports WHERE brand_id = :brandId")
            .param("brandId", brandId)
            .query((rs, rowNum) -> rs.getObject("site_logo_image_id", UUID.class))
            .optional().orElse(null);
    }

    /** The downloaded site logo in {@code images} and the background it reads on (null = unknown). */
    void saveSiteLogoImage(UUID brandId, UUID imageId, String background) {
        jdbc.sql("""
                UPDATE brand_imports SET site_logo_image_id = :imageId, site_logo_image_background = :background
                WHERE brand_id = :brandId
                """)
            .param("imageId", imageId)
            .param("background", background)
            .param("brandId", brandId)
            .update();
    }

    /** After a restart nothing is running any more. */
    int failInterrupted(String errorCode) {
        return jdbc.sql("""
                UPDATE brand_imports SET status = 'failed', error_code = :errorCode, finished_at = now(),
                    feed_not_modified = false, updated_at = now()
                WHERE status = 'running'
                """)
            .param("errorCode", errorCode)
            .update();
    }

    /**
     * The daily refresh: brands whose site is verified ({@code verifiedOnly}; in demo mode any
     * brand with a website), that have at
     * least one imported card, and whose last run started more than {@code interval} ago.
     */
    List<UUID> dueForRefresh(Duration interval, int limit, boolean verifiedOnly) {
        return jdbc.sql("""
                SELECT bi.brand_id
                FROM brand_imports bi
                JOIN brand_profiles bp ON bp.brand_id = bi.brand_id
                WHERE (NOT :verifiedOnly OR bp.site_verified_at IS NOT NULL)
                  AND bp.website_url IS NOT NULL
                  AND bi.status <> 'running'
                  AND (bi.started_at IS NULL OR bi.started_at < now() - :seconds * interval '1 second')
                  AND EXISTS (SELECT 1 FROM products p WHERE p.brand_id = bi.brand_id AND p.import_kind = 'site')
                ORDER BY bi.started_at NULLS FIRST
                LIMIT :limit
                """)
            .param("verifiedOnly", verifiedOnly)
            .param("seconds", interval.toSeconds())
            .param("limit", limit)
            .query(UUID.class)
            .list();
    }

    private static BrandImportState mapRow(ResultSet rs, int rowNum) throws SQLException {
        return new BrandImportState(
            rs.getObject("brand_id", UUID.class),
            rs.getString("status"),
            rs.getString("method"),
            Timestamps.instant(rs, "started_at"),
            Timestamps.instant(rs, "finished_at"),
            Timestamps.instant(rs, "last_success_at"),
            new BrandImportState.Counts(
                rs.getInt("found_count"),
                rs.getInt("created_count"),
                rs.getInt("updated_count"),
                rs.getInt("skipped_count"),
                rs.getInt("hidden_count"),
                rs.getInt("total_count"),
                rs.getInt("imported_count"),
                new BrandImportState.Skips(rs.getInt("skipped_not_clothing"), rs.getInt("skipped_sold_out"),
                    rs.getInt("skipped_not_uah"), rs.getInt("skipped_no_photo"), rs.getInt("skipped_other"))),
            rs.getString("error_code"),
            new BrandImportState.Feed(rs.getString("feed_validated_url"), rs.getString("feed_etag"),
                rs.getString("feed_last_modified"), Timestamps.instant(rs, "feed_fetched_at"),
                rs.getBoolean("feed_not_modified")));
    }
}
