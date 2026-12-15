package ua.fulla.brandprofile;

import java.sql.ResultSet;
import java.sql.SQLException;
import java.util.List;
import java.util.Optional;
import java.util.UUID;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Repository;
import ua.fulla.common.SiteDomain;
import ua.fulla.common.Timestamps;

/** SQL for {@code brand_profiles}. Every query is filtered by the brand ID from the session (T-7). */
@Repository
class BrandProfileRepository {

    private static final String COLUMNS =
        "brand_id, contact_name, name, logo_image_id, logo_url, website_url, consent_given_at, consent_text, verification_token, "
        + "site_verified_at, site_domain, feed_url, hero_photo_url, hero_mode, hero_photo_url_2, created_at, updated_at";

    private final JdbcClient jdbc;

    BrandProfileRepository(JdbcClient jdbc) {
        this.jdbc = jdbc;
    }

    /** The profile row of a new brand, with the contact name, name and website from registration (US-21). */
    void insert(UUID brandId, String contactName, String name, String websiteUrl) {
        jdbc.sql("""
                INSERT INTO brand_profiles (brand_id, contact_name, name, website_url)
                VALUES (:brandId, :contactName, :name, :websiteUrl)
                """)
            .param("brandId", brandId)
            .param("contactName", contactName)
            .param("name", name)
            .param("websiteUrl", websiteUrl)
            .update();
    }

    Optional<BrandProfile> findByBrandId(UUID brandId) {
        return jdbc.sql("SELECT " + COLUMNS + " FROM brand_profiles WHERE brand_id = :brandId")
            .param("brandId", brandId)
            .query(BrandProfileRepository::mapRow)
            .optional();
    }

    /**
     * Saves the name and, when {@code giveConsent}, records the consent (T-5). COALESCE keeps the
     * first consent time and text: a repeated or parallel consent never moves them, and nothing in
     * this statement can clear them (INV-09). The name is set in the same statement, so the
     * {@code CHECK (consent_given_at IS NULL OR name IS NOT NULL)} holds.
     */
    Optional<BrandProfile> updateNameAndConsent(UUID brandId, String contactName, String name, String websiteUrl,
            String feedUrl, UUID logoImageId, boolean giveConsent, String consentText) {
        return updateProfile(brandId, contactName, name, websiteUrl, feedUrl, logoImageId, giveConsent, consentText,
            null, false, null, false, null);
    }

    /**
     * {@link #updateNameAndConsent} and the hero slide (ADR-0032): {@code heroMode} null keeps the
     * stored mode; when {@code setHeroPhoto} / {@code setHeroPhoto2}, the first / second photo
     * too (null clears it); without it the stored photo stays.
     */
    Optional<BrandProfile> updateProfile(UUID brandId, String contactName, String name, String websiteUrl,
            String feedUrl, UUID logoImageId, boolean giveConsent, String consentText,
            String heroMode, boolean setHeroPhoto, String heroPhotoUrl, boolean setHeroPhoto2, String heroPhotoUrl2) {
        // ADR-0017: a website on another domain clears the site verification in the same statement.
        return jdbc.sql("""
                UPDATE brand_profiles SET
                    contact_name = COALESCE(CAST(:contactName AS varchar), contact_name),
                    name = :name,
                    website_url = :websiteUrl,
                    feed_url = CAST(:feedUrl AS varchar),
                    logo_image_id = CAST(:logoImageId AS uuid),
                    logo_url = NULL,
                    hero_mode = COALESCE(CAST(:heroMode AS varchar), hero_mode),
                    hero_photo_url = CASE WHEN :setHero THEN CAST(:heroPhotoUrl AS varchar)
                                          ELSE hero_photo_url END,
                    hero_photo_url_2 = CASE WHEN :setHero2 THEN CAST(:heroPhotoUrl2 AS varchar)
                                            ELSE hero_photo_url_2 END,
                    site_verified_at = CASE WHEN site_domain IS NOT DISTINCT FROM CAST(:siteDomain AS varchar)
                                            THEN site_verified_at END,
                    site_domain = CASE WHEN site_domain IS NOT DISTINCT FROM CAST(:siteDomain AS varchar)
                                       THEN site_domain END,
                    consent_given_at = CASE WHEN :give THEN COALESCE(consent_given_at, now())
                                            ELSE consent_given_at END,
                    consent_text = CASE WHEN :give THEN COALESCE(consent_text, :consentText)
                                        ELSE consent_text END,
                    updated_at = now()
                WHERE brand_id = :brandId
                RETURNING\s""" + COLUMNS)
            // null = not sent: the stored contact name stays (COALESCE above)
            .param("contactName", contactName)
            .param("name", name)
            .param("websiteUrl", websiteUrl)
            .param("feedUrl", feedUrl)
            .param("logoImageId", logoImageId)
            .param("siteDomain", SiteDomain.of(websiteUrl))
            .param("give", giveConsent)
            .param("consentText", consentText)
            .param("setHero", setHeroPhoto)
            .param("heroPhotoUrl", heroPhotoUrl)
            .param("heroMode", heroMode)
            .param("setHero2", setHeroPhoto2)
            .param("heroPhotoUrl2", heroPhotoUrl2)
            .param("brandId", brandId)
            .query(BrandProfileRepository::mapRow)
            .optional();
    }

    /**
     * ADR-0017: records a successful site verification. Only while the website is still the one
     * that was checked (a parallel profile save may have changed it); the first verification
     * time of a domain is kept. Empty when the website changed meanwhile.
     */
    Optional<BrandProfile> markSiteVerified(UUID brandId, String websiteUrl, String siteDomain) {
        return jdbc.sql("""
                UPDATE brand_profiles SET
                    site_verified_at = CASE WHEN site_domain = :siteDomain THEN site_verified_at ELSE now() END,
                    site_domain = :siteDomain,
                    updated_at = now()
                WHERE brand_id = :brandId AND website_url = :websiteUrl
                RETURNING\s""" + COLUMNS)
            .param("siteDomain", siteDomain)
            .param("brandId", brandId)
            .param("websiteUrl", websiteUrl)
            .query(BrandProfileRepository::mapRow)
            .optional();
    }

    /** The brand's store cities (data-model.md §2.7), in no particular order. */
    List<String> storeCities(UUID brandId) {
        return jdbc.sql("SELECT city_key FROM brand_store_cities WHERE brand_id = :brandId")
            .param("brandId", brandId)
            .query(String.class)
            .list();
    }

    /**
     * Makes the brand's store cities exactly {@code keys} (already checked against the
     * directory): rows not in the set go, new ones are added; the others stay untouched.
     * The table is a set (no history), so removing a city removes its row.
     */
    void replaceStoreCities(UUID brandId, List<String> keys) {
        jdbc.sql("""
                DELETE FROM brand_store_cities
                WHERE brand_id = :brandId AND NOT (city_key = ANY(CAST(:keys AS varchar[])))
                """)
            .param("brandId", brandId)
            .param("keys", keys.toArray(String[]::new))
            .update();
        for (String key : keys) {
            jdbc.sql("""
                    INSERT INTO brand_store_cities (brand_id, city_key) VALUES (:brandId, :key)
                    ON CONFLICT DO NOTHING
                    """)
                .param("brandId", brandId)
                .param("key", key)
                .update();
        }
    }

    private static BrandProfile mapRow(ResultSet rs, int rowNum) throws SQLException {
        return new BrandProfile(
            rs.getObject("brand_id", UUID.class),
            rs.getString("contact_name"),
            rs.getString("name"),
            rs.getObject("logo_image_id", UUID.class),
            rs.getString("logo_url"),
            rs.getString("website_url"),
            Timestamps.instant(rs, "consent_given_at"),
            rs.getString("consent_text"),
            rs.getString("verification_token"),
            Timestamps.instant(rs, "site_verified_at"),
            rs.getString("site_domain"),
            rs.getString("feed_url"),
            rs.getString("hero_photo_url"),
            rs.getString("hero_mode"),
            rs.getString("hero_photo_url_2"),
            Timestamps.instant(rs, "created_at"),
            Timestamps.instant(rs, "updated_at"));
    }

    /**
     * The saved names of all brands. The one query not filtered by a brand ID: only the dev demo
     * seed uses it (ADR-0022), never a request.
     */
    List<String> allNames() {
        return jdbc.sql("SELECT name FROM brand_profiles WHERE name IS NOT NULL").query(String.class).list();
    }
}
