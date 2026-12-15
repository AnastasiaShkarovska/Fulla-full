package ua.fulla.feed;

import java.sql.ResultSet;
import java.sql.SQLException;
import java.time.Instant;
import java.util.List;
import java.util.UUID;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Repository;

/**
 * Public reads for {@code GET /api/brands}: the owners of Published cards (INV-01) with their
 * card counts. Like the feed, it reads the brand profile or the source brand (data-model §5.3).
 */
@Repository
class BrandListRepository {

    /** One owner of Published cards, before the service decides what may be shown. */
    record BrandRow(
            String name,
            int productCount,
            boolean imported,
            boolean consented,
            UUID logoImageId,
            String logoUrl,
            /** The source site's logo is this brand's: a single-brand source or a marketplace (ADR-0020). */
            boolean ownsSourceLogo,
            String sourceLogoUrl,
            /** {@code catalog_sources.logo_background} ('light', 'dark' or '#rrggbb'); 'light' for registered brands. */
            String sourceLogoBackground,
            /** A registered brand: the logo of its own site, found by its site import (ADR-0017). */
            String siteLogoUrl,
            /**
             * The logo picture the dev import downloaded from the owner's site into {@code images}
             * (a registered brand: its site import; a source: its home page), or null.
             */
            UUID fetchedLogoImageId,
            /** The background that picture reads on ('light', 'dark', '#rrggbb'); null = unknown. */
            String fetchedLogoBackground,
            /** The registered brand's store cities, joined with commas; empty for source brands. */
            String storeCities,
            /**
             * When the owner appeared in FULLA: the brand account's registration; for an imported
             * brand the first import of its source brand, for a marketplace of its source.
             */
            Instant firstSeenAt,
            /** A registered brand's (first) photo for its hero slide; null for source brands. */
            String heroPhotoUrl,
            /** ADR-0032: a registered brand's hero mode (AUTO | WIDE | PAIR); AUTO for source brands. */
            String heroMode,
            /** ADR-0032: a registered brand's second hero photo (PAIR); null for source brands. */
            String heroPhotoUrl2) {}

    private final JdbcClient jdbc;

    BrandListRepository(JdbcClient jdbc) {
        this.jdbc = jdbc;
    }

    /**
     * Registered brands and source brands that have at least one Published card. A marketplace
     * source (ADR-0020, Всі. Свої) is one row under its own name, counting the cards of all its
     * collections. {@code owns_source_logo} says whether the source site's logo is the brand's:
     * for a marketplace (it is the brand) and for a source with no other brand (One By One,
     * Cher'17); not for a brand among others in an unmarked multi-brand source.
     */
    List<BrandRow> listWithPublishedCards() {
        return jdbc.sql("""
                SELECT bp.name, count(*) AS product_count, false AS imported,
                       bp.consent_given_at IS NOT NULL AS consented,
                       bp.logo_image_id, bp.logo_url,
                       false AS owns_source_logo, NULL AS source_logo_url,
                       'light' AS source_logo_background,
                       bi.site_logo_url,
                       bi.site_logo_image_id AS fetched_logo_image_id,
                       bi.site_logo_image_background AS fetched_logo_background,
                       COALESCE((SELECT array_to_string(array_agg(c.city_key), ',') FROM brand_store_cities c WHERE c.brand_id = bp.brand_id), '') AS store_cities,
                       ba.created_at AS first_seen_at,
                       bp.hero_photo_url, bp.hero_mode, bp.hero_photo_url_2
                FROM products p
                JOIN brand_profiles bp ON bp.brand_id = p.brand_id
                JOIN brand_accounts ba ON ba.id = bp.brand_id
                LEFT JOIN brand_imports bi ON bi.brand_id = bp.brand_id
                WHERE p.status = 'published'
                GROUP BY bp.brand_id, bp.name, bp.consent_given_at, bp.logo_image_id, bp.logo_url,
                         bi.site_logo_url, bi.site_logo_image_id, bi.site_logo_image_background, ba.created_at,
                         bp.hero_photo_url, bp.hero_mode, bp.hero_photo_url_2
                UNION ALL
                SELECT owner.name, count(*), true, false, NULL, NULL,
                       owner.marketplace
                           OR (SELECT count(*) FROM source_brands other WHERE other.source_id = owner.source_id) = 1,
                       owner.logo_url, owner.logo_background, NULL,
                       owner.logo_image_id, owner.logo_image_background, '', min(owner.first_seen_at), NULL,
                       'AUTO', NULL
                FROM (
                    -- A marketplace (ADR-0020) is one owner: all its source brands together.
                    SELECT COALESCE(cs.marketplace_name, sb.name) AS name,
                           cs.id AS source_id,
                           CASE WHEN cs.marketplace_name IS NULL THEN sb.id END AS source_brand_id,
                           cs.marketplace_name IS NOT NULL AS marketplace,
                           cs.logo_url, cs.logo_background, cs.logo_image_id, cs.logo_image_background,
                           CASE WHEN cs.marketplace_name IS NULL THEN sb.created_at ELSE cs.created_at END
                               AS first_seen_at
                    FROM products p
                    JOIN source_brands sb ON sb.id = p.source_brand_id
                    JOIN catalog_sources cs ON cs.id = sb.source_id
                    WHERE p.status = 'published'
                ) owner
                GROUP BY owner.source_id, owner.source_brand_id, owner.name, owner.marketplace, owner.logo_url,
                         owner.logo_background, owner.logo_image_id, owner.logo_image_background
                """)
            .query(BrandListRepository::mapRow)
            .list();
    }

    private static BrandRow mapRow(ResultSet rs, int rowNum) throws SQLException {
        return new BrandRow(
            rs.getString("name"),
            rs.getInt("product_count"),
            rs.getBoolean("imported"),
            rs.getBoolean("consented"),
            rs.getObject("logo_image_id", UUID.class),
            rs.getString("logo_url"),
            rs.getBoolean("owns_source_logo"),
            rs.getString("source_logo_url"),
            rs.getString("source_logo_background"),
            rs.getString("site_logo_url"),
            rs.getObject("fetched_logo_image_id", UUID.class),
            rs.getString("fetched_logo_background"),
            rs.getString("store_cities"),
            rs.getTimestamp("first_seen_at").toInstant(),
            rs.getString("hero_photo_url"),
            rs.getString("hero_mode"),
            rs.getString("hero_photo_url_2"));
    }
}
