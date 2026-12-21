package ua.fulla.products;

import java.sql.ResultSet;
import java.sql.SQLException;
import java.util.Collection;
import java.util.List;
import java.util.Optional;
import java.util.UUID;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Repository;
import tools.jackson.databind.json.JsonMapper;
import ua.fulla.common.Timestamps;

/**
 * SQL for {@code products}. Every brand query is filtered by the brand ID from the session (T-7);
 * the brand name is always joined from {@code brand_profiles} (INV-03). Imported cards
 * ({@code brand_id IS NULL}, ADR-0014) are only written by the two import methods, so brand
 * queries never see them (T-17).
 */
@Repository
class ProductRepository {

    private static final String SELECT_CARD = """
        SELECT p.id, p.brand_id, p.name, bp.name AS brand_name, p.price_uah, p.photo_image_id, p.photo_url,
               p.product_url, p.status, p.published_at, p.first_published_at, p.created_at, p.updated_at, p.source_url,
               array_to_string(p.edited_fields, ',') AS edited_fields, p.missing_since, p.category,
               p.gender, p.import_kind, p.old_price_uah, p.sale_ends_at
        FROM products p
        JOIN brand_profiles bp ON bp.brand_id = p.brand_id
        """;

    private static final JsonMapper JSON = JsonMapper.builder().build();

    /** {@code products.import_kind}: a card imported from the brand's site (ADR-0017). */
    static final String SITE = "site";
    /** {@code products.import_kind}: a card from the brand's CSV file (ADR-0017, addendum (3)). */
    static final String CSV = "csv";

    private final JdbcClient jdbc;

    ProductRepository(JdbcClient jdbc) {
        this.jdbc = jdbc;
    }

    /**
     * T-2: inserts a draft only if the brand name is saved, in the same statement.
     * Empty when the profile has no name (state Incomplete).
     */
    Optional<UUID> insertDraft(UUID brandId, ProductDraft draft, ProductCategory category, boolean manual,
            ProductGender gender, boolean genderManual) {
        // The casts give the nullable parameters a type when they are NULL.
        return jdbc.sql("""
                INSERT INTO products (brand_id, name, price_uah, photo_image_id, photo_url, product_url, status,
                                      category, category_set_manually, gender, gender_set_manually,
                                      old_price_uah, sale_ends_at)
                SELECT brand_id, :name, :priceUah, CAST(:photoImageId AS uuid), CAST(:photoUrl AS varchar),
                       :productUrl, 'draft', :category, :manual, :gender, :genderManual,
                       CAST(:oldPriceUah AS integer), CAST(:saleEndsAt AS timestamptz)
                FROM brand_profiles
                WHERE brand_id = :brandId AND name IS NOT NULL
                RETURNING id
                """)
            .param("brandId", brandId)
            .param("name", draft.name())
            .param("priceUah", draft.priceUah())
            .param("photoImageId", draft.photoImageId())
            .param("photoUrl", draft.photoUrl())
            .param("productUrl", draft.productUrl())
            .param("category", category.key())
            .param("manual", manual)
            .param("gender", gender.key())
            .param("genderManual", genderManual)
            .param("oldPriceUah", draft.oldPriceUah())
            .param("saleEndsAt", draft.saleEndsAt() == null ? null : java.sql.Timestamp.from(draft.saleEndsAt()))
            .query(UUID.class)
            .optional()
            .map(this::indexed);
    }

    Optional<ProductCard> findOwn(UUID id, UUID brandId) {
        return jdbc.sql(SELECT_CARD + "WHERE p.id = :id AND p.brand_id = :brandId")
            .param("id", id)
            .param("brandId", brandId)
            .query(ProductRepository::mapRow)
            .optional();
    }

    /**
     * T-1: Draft → Published in one statement, only if the card is the brand's own Draft that its
     * site still lists (not «Немає на сайті», ADR-0017) and the brand has given consent (ADR-0009, no check-then-update). A republish gets a new
     * {@code published_at}, so the card moves to the end of the brand's cards in the feed.
     * Returns the number of changed rows: 1 or 0.
     */
    int publish(UUID id, UUID brandId) {
        return jdbc.sql("""
                UPDATE products SET status = 'published', published_at = now(),
                    -- ADR-0036: the first publication only; a republish keeps it.
                    first_published_at = COALESCE(first_published_at, now()), updated_at = now()
                WHERE id = :id AND brand_id = :brandId AND status = 'draft' AND missing_since IS NULL
                  AND EXISTS (SELECT 1 FROM brand_profiles
                              WHERE brand_id = :brandId AND consent_given_at IS NOT NULL)
                """)
            .param("id", id)
            .param("brandId", brandId)
            .update();
    }

    /** T-4: Published → Draft in one statement, only for the brand's own Published card. Returns 1 or 0. */
    int unpublish(UUID id, UUID brandId) {
        return jdbc.sql("""
                UPDATE products SET status = 'draft', published_at = NULL, updated_at = now()
                WHERE id = :id AND brand_id = :brandId AND status = 'published'
                """)
            .param("id", id)
            .param("brandId", brandId)
            .update();
    }

    /**
     * T-3: edits the brand's own Draft in one statement; a Published card is not changed
     * (INV-10). For a card imported from the brand's site (ADR-0017) every field whose value
     * changes is added to {@code edited_fields}, so a re-import never overwrites it. {@code old}
     * is the row as it was before this statement. A category in the request that differs from
     * the stored one marks it as chosen by hand (ADR-0019); no category keeps the stored one.
     * Returns 1 or 0.
     */
    int updateDraft(UUID id, UUID brandId, ProductDraft draft) {
        int updated = jdbc.sql("""
                UPDATE products p SET
                    name = :name,
                    price_uah = :priceUah,
                    old_price_uah = CAST(:oldPriceUah AS integer),
                    sale_ends_at = CAST(:saleEndsAt AS timestamptz),
                    photo_image_id = CAST(:photoImageId AS uuid),
                    photo_url = CAST(:photoUrl AS varchar),
                    product_url = :productUrl,
                    category = COALESCE(CAST(:category AS varchar), old.category),
                    category_set_manually = old.category_set_manually
                        OR COALESCE(CAST(:category AS varchar) <> old.category, false),
                    gender = COALESCE(CAST(:gender AS varchar), old.gender),
                    gender_set_manually = old.gender_set_manually
                        OR COALESCE(CAST(:gender AS varchar) <> old.gender, false),
                    updated_at = now(),
                    edited_fields = CASE WHEN old.import_kind IS DISTINCT FROM 'site' THEN old.edited_fields ELSE ARRAY(
                        SELECT DISTINCT f FROM unnest(old.edited_fields || array_remove(ARRAY[
                            CASE WHEN old.name IS DISTINCT FROM :name THEN 'name' END,
                            CASE WHEN old.price_uah IS DISTINCT FROM :priceUah
                                   OR old.old_price_uah IS DISTINCT FROM CAST(:oldPriceUah AS integer)
                                 THEN 'price_uah' END,
                            CASE WHEN old.photo_url IS DISTINCT FROM CAST(:photoUrl AS varchar)
                                   OR old.photo_image_id IS DISTINCT FROM CAST(:photoImageId AS uuid)
                                 THEN 'photo' END,
                            CASE WHEN old.product_url IS DISTINCT FROM :productUrl THEN 'product_url' END
                        ]::text[], NULL)) AS f ORDER BY f) END
                FROM products old
                WHERE p.id = old.id AND p.id = :id AND p.brand_id = :brandId AND p.status = 'draft'
                """)
            .param("id", id)
            .param("brandId", brandId)
            .param("name", draft.name())
            .param("priceUah", draft.priceUah())
            .param("photoImageId", draft.photoImageId())
            .param("photoUrl", draft.photoUrl())
            .param("productUrl", draft.productUrl())
            .param("category", draft.category() == null ? null : draft.category().key())
            .param("gender", draft.gender() == null ? null : draft.gender().key())
            .param("oldPriceUah", draft.oldPriceUah())
            .param("saleEndsAt", draft.saleEndsAt() == null ? null : java.sql.Timestamp.from(draft.saleEndsAt()))
            .update();
        if (updated == 1) {
            indexed(id);
        }
        return updated;
    }

    /**
     * T-1 for many cards at once: the brand's own Drafts among {@code ids} are published in one
     * statement, only if the brand has given consent. Returns the IDs that were published.
     */
    List<UUID> publishMany(Collection<UUID> ids, UUID brandId) {
        return jdbc.sql("""
                UPDATE products SET status = 'published', published_at = now(),
                    -- ADR-0036: the first publication only; a republish keeps it.
                    first_published_at = COALESCE(first_published_at, now()), updated_at = now()
                WHERE id IN (:ids) AND brand_id = :brandId AND status = 'draft' AND missing_since IS NULL
                  AND EXISTS (SELECT 1 FROM brand_profiles
                              WHERE brand_id = :brandId AND consent_given_at IS NOT NULL)
                RETURNING id
                """)
            .param("ids", List.copyOf(ids))
            .param("brandId", brandId)
            .query(UUID.class)
            .list();
    }

    /**
     * T-4 for many cards at once: the brand's own Published cards among {@code ids} go back to
     * Draft in one statement. Returns the IDs that changed; foreign, unknown and Draft cards are
     * not touched.
     */
    List<UUID> unpublishMany(Collection<UUID> ids, UUID brandId) {
        return jdbc.sql("""
                UPDATE products SET status = 'draft', published_at = NULL, updated_at = now()
                WHERE id IN (:ids) AND brand_id = :brandId AND status = 'published'
                RETURNING id
                """)
            .param("ids", List.copyOf(ids))
            .param("brandId", brandId)
            .query(UUID.class)
            .list();
    }

    // ---------- brand site import (ADR-0017) ----------

    /**
     * Updates the brand's imported card of {@code externalId}. Fields in {@code edited_fields}
     * keep the brand's values; sizes, colours, material and description always follow the site.
     * The guessed category is applied unless the brand chose one by hand (ADR-0019).
     * Works on Published cards too (the ADR-0017 exception to INV-10). A card that was «Немає на
     * сайті» is listed again: it becomes an ordinary Draft (not published) and counts as changed.
     * Empty when the brand has no such card; otherwise whether any stored value changed.
     */
    Optional<Boolean> updateBrandImported(BrandImportedCard card) {
        Optional<Boolean> changed = jdbc.sql("""
                UPDATE products p SET
                    name = CASE WHEN 'name' = ANY(old.edited_fields) THEN old.name ELSE :name END,
                    price_uah = CASE WHEN 'price_uah' = ANY(old.edited_fields) THEN old.price_uah ELSE :priceUah END,
                    -- the site's sale goes with its price; a price the brand edited keeps its own
                    old_price_uah = CASE WHEN 'price_uah' = ANY(old.edited_fields) THEN old.old_price_uah
                                         ELSE CAST(:oldPriceUah AS integer) END,
                    sale_ends_at = CASE WHEN 'price_uah' = ANY(old.edited_fields) THEN old.sale_ends_at END,
                    photo_url = CASE WHEN 'photo' = ANY(old.edited_fields) THEN old.photo_url ELSE :photoUrl END,
                    photo_image_id = CASE WHEN 'photo' = ANY(old.edited_fields) THEN old.photo_image_id END,
                    product_url = CASE WHEN 'product_url' = ANY(old.edited_fields) THEN old.product_url
                                       ELSE :productUrl END,
                    sizes = CAST(:sizes AS jsonb),
                    colors = CAST(:colors AS jsonb),
                    material = CAST(:material AS varchar),
                    description = CAST(:description AS text),
                    category = CASE WHEN old.category_set_manually THEN old.category ELSE :category END,
                    gender = CASE WHEN old.gender_set_manually THEN old.gender ELSE :gender END,
                    source_url = :sourceUrl,
                    last_synced_at = now(),
                    -- listed again: an ordinary Draft (never published automatically), back in the list
                    missing_since = NULL,
                    removed_from_list_at = NULL,
                    updated_at = now()
                FROM products old
                WHERE p.id = old.id AND p.brand_id = :brandId AND p.import_kind = 'site'
                  AND p.external_id = :externalId
                RETURNING (p.name, p.price_uah, p.old_price_uah, p.photo_url, p.product_url, p.sizes, p.colors,
                           p.material, p.description, p.category, p.gender)
                          IS DISTINCT FROM
                          (old.name, old.price_uah, old.old_price_uah, old.photo_url, old.product_url, old.sizes,
                           old.colors, old.material, old.description, old.category, old.gender)
                          OR old.missing_since IS NOT NULL AS changed
                """)
            .param("brandId", card.brandId())
            .param("externalId", card.externalId())
            .param("name", card.name())
            .param("priceUah", card.priceUah())
            .param("oldPriceUah", card.oldPriceUah())
            .param("photoUrl", card.photoUrl())
            .param("productUrl", card.productUrl())
            .param("sizes", toJson(card.sizes()))
            .param("colors", toJson(card.colors()))
            .param("material", card.material())
            .param("description", card.description())
            .param("sourceUrl", card.sourceUrl())
            .param("category", card.category().key())
            .param("gender", card.gender().key())
            .query(Boolean.class)
            .optional();
        if (changed.isPresent()) {
            findIdsByExternalIds(card.brandId(), SITE, List.of(card.externalId())).forEach(this::indexed);
        }
        return changed;
    }

    /**
     * A new Draft from the brand's site. T-2 in the same statement: only when the brand name is
     * saved. Empty when the name is missing or the card already exists (a parallel import).
     */
    Optional<UUID> insertBrandImported(BrandImportedCard card) {
        return jdbc.sql("""
                INSERT INTO products (brand_id, import_kind, external_id, source_url, last_synced_at, name, price_uah,
                                      old_price_uah, photo_url, product_url, sizes, colors, material, description,
                                      status, category, gender)
                SELECT brand_id, 'site', :externalId, :sourceUrl, now(), :name, :priceUah,
                       CAST(:oldPriceUah AS integer), :photoUrl,
                       :productUrl, CAST(:sizes AS jsonb), CAST(:colors AS jsonb), CAST(:material AS varchar),
                       CAST(:description AS text), 'draft', :category, :gender
                FROM brand_profiles
                WHERE brand_id = :brandId AND name IS NOT NULL
                ON CONFLICT (brand_id, import_kind, external_id) DO NOTHING
                RETURNING id
                """)
            .param("brandId", card.brandId())
            .param("externalId", card.externalId())
            .param("sourceUrl", card.sourceUrl())
            .param("name", card.name())
            .param("priceUah", card.priceUah())
            .param("oldPriceUah", card.oldPriceUah())
            .param("photoUrl", card.photoUrl())
            .param("productUrl", card.productUrl())
            .param("sizes", toJson(card.sizes()))
            .param("colors", toJson(card.colors()))
            .param("material", card.material())
            .param("description", card.description())
            .param("category", card.category().key())
            .param("gender", card.gender().key())
            .query(UUID.class)
            .optional()
            .map(this::indexed);
    }

    /**
     * IDs of the brand's own cards of one import kind ({@link #SITE} or {@link #CSV}) with these
     * external IDs (ADR-0022 dev demo seed; the CSV import).
     */
    List<UUID> findIdsByExternalIds(UUID brandId, String importKind, Collection<String> externalIds) {
        if (externalIds.isEmpty()) {
            return List.of();
        }
        return jdbc.sql("""
                SELECT id FROM products
                WHERE brand_id = :brandId AND import_kind = :kind AND external_id IN (:ids)
                """)
            .param("brandId", brandId)
            .param("kind", importKind)
            .param("ids", List.copyOf(externalIds))
            .query(UUID.class)
            .list();
    }

    /** Published imported cards of the brand among {@code externalIds} go to Draft. Returns how many. */
    int hideBrandImported(UUID brandId, Collection<String> externalIds) {
        if (externalIds.isEmpty()) {
            return 0;
        }
        return jdbc.sql("""
                UPDATE products SET status = 'draft', published_at = NULL, updated_at = now()
                WHERE brand_id = :brandId AND status = 'published' AND import_kind = 'site'
                  AND external_id IN (:ids)
                """)
            .param("brandId", brandId)
            .param("ids", List.copyOf(externalIds))
            .update();
    }

    /**
     * After a complete listing of the site (ADR-0017): the brand's imported cards that the site
     * no longer lists become «Немає на сайті» ({@code missing_since}) in one statement; a
     * Published one goes to Draft at the same time, so it leaves the feed. Never deletes;
     * hand-made cards ({@code external_id IS NULL}) are never touched. An empty listing marks
     * nothing. Returns how many of the marked cards were Published.
     */
    int markMissingBrandImported(UUID brandId, Collection<String> listedExternalIds) {
        if (listedExternalIds.isEmpty()) {
            return 0;
        }
        return (int) jdbc.sql("""
                UPDATE products p SET status = 'draft', published_at = NULL, missing_since = now(),
                    updated_at = now()
                FROM products old
                WHERE p.id = old.id AND p.brand_id = :brandId AND p.import_kind = 'site'
                  AND p.missing_since IS NULL AND p.external_id NOT IN (:listed)
                RETURNING old.status = 'published' AS was_published
                """)
            .param("brandId", brandId)
            .param("listed", List.copyOf(listedExternalIds))
            .query(Boolean.class)
            .list().stream().filter(Boolean.TRUE::equals).count();
    }

    // ---------- brand CSV import (ADR-0017, addendum 2026-12-02 (3)) ----------

    /**
     * Updates the brand's CSV card of this «Артикул». The file wins: every field takes the file's
     * value (no {@code edited_fields}); the category counts as chosen by the brand. Works on
     * Published cards too (the import exception to INV-10). A card that was «Немає у файлі» is
     * listed again: an ordinary Draft, back in the list, counted as changed. Empty when the brand
     * has no such card; otherwise whether any stored value changed.
     */
    Optional<Boolean> updateCsvImported(CsvImportedCard card) {
        Optional<Boolean> changed = jdbc.sql("""
                UPDATE products p SET
                    name = :name,
                    price_uah = :priceUah,
                    old_price_uah = CAST(:oldPriceUah AS integer),
                    sale_ends_at = CAST(:saleEndsAt AS timestamptz),
                    photo_url = :photoUrl,
                    photo_image_id = NULL,
                    extra_photo_urls = ARRAY(SELECT jsonb_array_elements_text(CAST(:extraPhotos AS jsonb))),
                    product_url = :productUrl,
                    sizes = CAST(:sizes AS jsonb),
                    colors = CAST(:colors AS jsonb),
                    description = CAST(:description AS text),
                    category = :category,
                    category_set_manually = true,
                    gender = CASE WHEN old.gender_set_manually THEN old.gender ELSE :gender END,
                    last_synced_at = now(),
                    missing_since = NULL,
                    removed_from_list_at = NULL,
                    updated_at = now()
                FROM products old
                WHERE p.id = old.id AND p.brand_id = :brandId AND p.import_kind = 'csv' AND p.external_id = :sku
                RETURNING (p.name, p.price_uah, p.old_price_uah, p.sale_ends_at, p.photo_url, p.extra_photo_urls,
                           p.product_url, p.sizes, p.colors, p.description, p.category, p.gender)
                          IS DISTINCT FROM
                          (old.name, old.price_uah, old.old_price_uah, old.sale_ends_at, old.photo_url,
                           old.extra_photo_urls,
                           old.product_url, old.sizes, old.colors, old.description, old.category, old.gender)
                          OR old.missing_since IS NOT NULL OR old.photo_image_id IS NOT NULL AS changed
                """)
            .param("brandId", card.brandId())
            .param("sku", card.sku())
            .param("name", card.name())
            .param("priceUah", card.priceUah())
            .param("oldPriceUah", card.oldPriceUah())
            .param("saleEndsAt", card.saleEndsAt() == null ? null : java.sql.Timestamp.from(card.saleEndsAt()))
            .param("photoUrl", card.photoUrl())
            .param("extraPhotos", JSON.writeValueAsString(card.extraPhotoUrls()))
            .param("productUrl", card.productUrl())
            .param("sizes", toJson(card.sizes()))
            .param("colors", toJson(card.colors()))
            .param("description", card.description())
            .param("category", card.category().key())
            .param("gender", card.gender().key())
            .query(Boolean.class)
            .optional();
        if (changed.isPresent()) {
            findIdsByExternalIds(card.brandId(), CSV, List.of(card.sku())).forEach(this::indexed);
        }
        return changed;
    }

    /**
     * A new Draft from the brand's CSV file. T-2 in the same statement: only when the brand name
     * is saved. Empty when the name is missing or the card already exists (a parallel upload).
     */
    Optional<UUID> insertCsvImported(CsvImportedCard card) {
        return jdbc.sql("""
                INSERT INTO products (brand_id, import_kind, external_id, last_synced_at, name, price_uah,
                                      old_price_uah, sale_ends_at, photo_url, extra_photo_urls, product_url, sizes,
                                      colors, description, status, category, category_set_manually, gender)
                SELECT brand_id, 'csv', :sku, now(), :name, :priceUah, CAST(:oldPriceUah AS integer),
                       CAST(:saleEndsAt AS timestamptz), :photoUrl,
                       ARRAY(SELECT jsonb_array_elements_text(CAST(:extraPhotos AS jsonb))), :productUrl,
                       CAST(:sizes AS jsonb), CAST(:colors AS jsonb), CAST(:description AS text), 'draft',
                       :category, true, :gender
                FROM brand_profiles
                WHERE brand_id = :brandId AND name IS NOT NULL
                ON CONFLICT (brand_id, import_kind, external_id) DO NOTHING
                RETURNING id
                """)
            .param("brandId", card.brandId())
            .param("sku", card.sku())
            .param("name", card.name())
            .param("priceUah", card.priceUah())
            .param("oldPriceUah", card.oldPriceUah())
            .param("saleEndsAt", card.saleEndsAt() == null ? null : java.sql.Timestamp.from(card.saleEndsAt()))
            .param("photoUrl", card.photoUrl())
            .param("extraPhotos", JSON.writeValueAsString(card.extraPhotoUrls()))
            .param("productUrl", card.productUrl())
            .param("sizes", toJson(card.sizes()))
            .param("colors", toJson(card.colors()))
            .param("description", card.description())
            .param("category", card.category().key())
            .param("gender", card.gender().key())
            .query(UUID.class)
            .optional()
            .map(this::indexed);
    }

    /**
     * After an upload: the brand's CSV cards whose «Артикул» is not in the file become «Немає у
     * файлі» ({@code missing_since}) in one statement; a Published one goes to Draft at the same
     * time (it leaves the feed). Never deletes; site and hand-made cards are never touched. An
     * empty list marks nothing. Returns, per marked card, whether it was Published.
     */
    List<Boolean> markMissingCsvImported(UUID brandId, Collection<String> skusInFile) {
        if (skusInFile.isEmpty()) {
            return List.of();
        }
        return jdbc.sql("""
                UPDATE products p SET status = 'draft', published_at = NULL, missing_since = now(),
                    updated_at = now()
                FROM products old
                WHERE p.id = old.id AND p.brand_id = :brandId AND p.import_kind = 'csv'
                  AND p.missing_since IS NULL AND p.external_id NOT IN (:skus)
                RETURNING old.status = 'published' AS was_published
                """)
            .param("brandId", brandId)
            .param("skus", List.copyOf(skusInFile))
            .query(Boolean.class)
            .list();
    }

    /** Every photo URL the brand's CSV cards store now (they opened as images when imported). */
    List<String> csvPhotoUrls(UUID brandId) {
        return jdbc.sql("""
                SELECT DISTINCT url FROM products p,
                    unnest(array_prepend(p.photo_url, p.extra_photo_urls)) AS url
                WHERE p.brand_id = :brandId AND p.import_kind = 'csv' AND url IS NOT NULL
                """)
            .param("brandId", brandId)
            .query(String.class)
            .list();
    }

    /**
     * «Прибрати зі списку»: hides a «Немає на сайті» card from the cabinet list. Only the brand's
     * own missing card; the row stays (no deletion). Returns 1, or 0 when nothing changed.
     */
    int removeFromList(UUID id, UUID brandId) {
        return jdbc.sql("""
                UPDATE products SET removed_from_list_at = now(), updated_at = now()
                WHERE id = :id AND brand_id = :brandId AND missing_since IS NOT NULL
                  AND removed_from_list_at IS NULL
                """)
            .param("id", id)
            .param("brandId", brandId)
            .update();
    }

    /**
     * The cabinet list (US-25.1 S1, US-21.1 S1): newest first, «Немає на сайті» cards at the end
     * (ADR-0017). Left out: cards removed from the list by the brand and cards missing for longer
     * than {@code keepMissing}; they stay in the table.
     */
    List<ProductCard> listOwn(UUID brandId, java.time.Duration keepMissing) {
        return jdbc.sql(SELECT_CARD + """
                WHERE p.brand_id = :brandId AND p.removed_from_list_at IS NULL
                  AND (p.missing_since IS NULL OR p.missing_since > now() - :keepSeconds * interval '1 second')
                ORDER BY (p.missing_since IS NOT NULL), p.created_at DESC, p.id DESC
                """)
            .param("brandId", brandId)
            .param("keepSeconds", keepMissing.toSeconds())
            .query(ProductRepository::mapRow)
            .list();
    }

    /**
     * T-15: one statement per imported item. The conflict target only matches rows with a
     * {@code source_id}, so brand cards are never touched. An available item is Published and an
     * existing card keeps its {@code published_at} (feed position); an unavailable one goes to Draft.
     * Sizes: the source's, except that a card whose stock was read from its page
     * ({@code stock_checked_at}, ADR-0014 addendum (3)) keeps a size's stored {@code quantity} while
     * the source still has that size in stock and gives no quantity itself (the feed of Всі. Свої
     * never does); a size out of stock loses it.
     */
    /** Every card of the demo source gets {@code gender}; never one set by hand. */
    int setImportedGender(UUID sourceId, ProductGender gender) {
        return jdbc.sql("""
                UPDATE products SET gender = :gender, updated_at = now()
                WHERE source_id = :sourceId AND NOT gender_set_manually AND gender <> :gender
                """)
            .param("sourceId", sourceId)
            .param("gender", gender.key())
            .update();
    }

    UUID upsertImported(ImportedCard card) {
        UUID id = jdbc.sql("""
                INSERT INTO products (source_id, source_brand_id, external_id, last_synced_at, name, price_uah,
                                      photo_url, product_url, sizes, colors, material, description, category,
                                      gender, status, published_at, first_published_at, source_page_url,
                                      source_lastmod, model_key)
                VALUES (:sourceId, :sourceBrandId, :externalId, now(), :name, :priceUah,
                        :photoUrl, :productUrl, CAST(:sizes AS jsonb), CAST(:colors AS jsonb),
                        CAST(:material AS varchar), CAST(:description AS text), :category, :gender,
                        CAST(:status AS varchar), CASE WHEN CAST(:status AS varchar) = 'published' THEN now() END,
                        CASE WHEN CAST(:status AS varchar) = 'published' THEN now() END,
                        CAST(:pageUrl AS text), CAST(:lastmod AS varchar), CAST(:modelKey AS varchar))
                ON CONFLICT (source_id, external_id) DO UPDATE SET
                    source_brand_id = EXCLUDED.source_brand_id,
                    name = EXCLUDED.name,
                    price_uah = EXCLUDED.price_uah,
                    photo_url = EXCLUDED.photo_url,
                    product_url = EXCLUDED.product_url,
                    -- jsonb_exists(x, k) = «x ? k»; the «?» would be read as a JDBC placeholder.
                    sizes = CASE
                        WHEN EXCLUDED.sizes IS NULL OR products.stock_checked_at IS NULL
                            OR products.sizes IS NULL THEN EXCLUDED.sizes
                        ELSE (SELECT COALESCE(jsonb_agg(
                                CASE WHEN NOT COALESCE((n.elem ->> 'available')::boolean, false)
                                          OR jsonb_exists(n.elem, 'quantity') THEN n.elem
                                     ELSE n.elem || COALESCE((
                                         SELECT jsonb_build_object('quantity', o.elem -> 'quantity')
                                         FROM jsonb_array_elements(products.sizes) AS o(elem)
                                         WHERE lower(btrim(o.elem ->> 'label')) = lower(btrim(n.elem ->> 'label'))
                                           AND jsonb_exists(o.elem, 'quantity')
                                         LIMIT 1), '{}'::jsonb)
                                END ORDER BY n.ord), '[]'::jsonb)
                              FROM jsonb_array_elements(EXCLUDED.sizes) WITH ORDINALITY AS n(elem, ord))
                    END,
                    colors = EXCLUDED.colors,
                    material = EXCLUDED.material,
                    description = EXCLUDED.description,
                    category = EXCLUDED.category,
                    gender = EXCLUDED.gender,
                    source_page_url = COALESCE(EXCLUDED.source_page_url, products.source_page_url),
                    source_lastmod = EXCLUDED.source_lastmod,
                    -- A product split by colour ('g:'); without one, indexed() sets the 'n:' key.
                    model_key = EXCLUDED.model_key,
                    last_synced_at = now(),
                    updated_at = now(),
                    status = EXCLUDED.status,
                    published_at = CASE WHEN EXCLUDED.status = 'published'
                                        THEN COALESCE(products.published_at, now()) END,
                    -- ADR-0036: a card that comes back to its site is not new again.
                    first_published_at = CASE WHEN EXCLUDED.status = 'published'
                                              THEN COALESCE(products.first_published_at, now())
                                              ELSE products.first_published_at END
                RETURNING id
                """)
            .param("sourceId", card.sourceId())
            .param("sourceBrandId", card.sourceBrandId())
            .param("externalId", card.externalId())
            .param("name", card.name())
            .param("priceUah", card.priceUah())
            .param("photoUrl", card.photoUrl())
            .param("productUrl", card.productUrl())
            .param("sizes", toJson(card.sizes()))
            .param("colors", toJson(card.colors()))
            .param("material", card.material())
            .param("description", card.description())
            .param("category", card.category().key())
            .param("gender", card.gender().key())
            .param("status", card.available() ? "published" : "draft")
            .param("pageUrl", card.pageUrl())
            .param("lastmod", card.lastmod())
            .param("modelKey", card.modelKey())
            .query(UUID.class)
            .single();
        return indexed(id);
    }

    /**
     * The pages of the source's cards as the last import saw them: page URL → its
     * {@code <lastmod>} (may be null) and the time of the last sync.
     */
    java.util.Map<String, ImportedPage> importedPages(UUID sourceId) {
        java.util.Map<String, ImportedPage> result = new java.util.HashMap<>();
        jdbc.sql("""
                SELECT source_page_url, source_lastmod, last_synced_at FROM products
                WHERE source_id = :sourceId AND source_page_url IS NOT NULL
                """)
            .param("sourceId", sourceId)
            .query((rs, rowNum) -> new ImportedPage(rs.getString("source_page_url"), rs.getString("source_lastmod"),
                Timestamps.instant(rs, "last_synced_at")))
            .list()
            .forEach(page -> result.put(page.pageUrl(), page));
        return result;
    }

    /**
     * Up to {@code limit} Published cards of the source with sizes, for the stock check of their
     * product pages (ADR-0014 addendum (3)): never checked first, then the oldest check.
     */
    List<StockCandidate> stockCandidates(UUID sourceId, int limit) {
        return jdbc.sql("""
                SELECT id, product_url, sizes::text AS sizes FROM products
                WHERE source_id = :sourceId AND status = 'published' AND sizes IS NOT NULL
                  AND jsonb_array_length(sizes) > 0
                ORDER BY stock_checked_at NULLS FIRST, id
                LIMIT :limit
                """)
            .param("sourceId", sourceId)
            .param("limit", Math.max(0, limit))
            .query((rs, rowNum) -> new StockCandidate(rs.getObject("id", UUID.class), rs.getString("product_url"),
                sizesFromJson(rs.getString("sizes"))))
            .list();
    }

    /** The sizes with the quantities read from the card's page, and the time of the check. */
    void saveStock(UUID id, List<ProductSize> sizes) {
        jdbc.sql("""
                UPDATE products SET sizes = CAST(:sizes AS jsonb), stock_checked_at = now()
                WHERE id = :id AND source_id IS NOT NULL
                """)
            .param("sizes", toJson(sizes))
            .param("id", id)
            .update();
    }

    /** Dev re-import from scratch: every page of the source is read again on its next pass. */
    int forgetImportedLastmods(UUID sourceId) {
        return jdbc.sql("UPDATE products SET source_lastmod = NULL WHERE source_id = :sourceId")
            .param("sourceId", sourceId)
            .update();
    }

    /** The cards of these pages are still on the site, unchanged: only their sync time moves. */
    int touchImported(UUID sourceId, Collection<String> pageUrls) {
        int touched = 0;
        List<String> urls = List.copyOf(pageUrls);
        for (int from = 0; from < urls.size(); from += 500) {
            touched += jdbc.sql("""
                    UPDATE products SET last_synced_at = now()
                    WHERE source_id = :sourceId AND source_page_url IN (:urls)
                    """)
                .param("sourceId", sourceId)
                .param("urls", urls.subList(from, Math.min(from + 500, urls.size())))
                .update();
        }
        return touched;
    }

    /**
     * The end of a complete pass over the source's catalogue: its Published cards that were not
     * synced since the pass started are no longer on the site and go to Draft (nothing deleted).
     */
    int unpublishImportedNotSyncedSince(UUID sourceId, java.time.Instant passStartedAt) {
        return jdbc.sql("""
                UPDATE products SET status = 'draft', published_at = NULL, updated_at = now()
                WHERE source_id = :sourceId AND status = 'published'
                  AND (last_synced_at IS NULL OR last_synced_at < :since)
                """)
            .param("sourceId", sourceId)
            .param("since", java.sql.Timestamp.from(passStartedAt))
            .update();
    }

    /**
     * T-16: imported cards of the source that were not in a complete run go to Draft; nothing
     * is deleted. Returns the number of hidden cards.
     */
    int unpublishMissingImported(UUID sourceId, Collection<String> seenExternalIds) {
        if (seenExternalIds.isEmpty()) {
            return jdbc.sql("""
                    UPDATE products SET status = 'draft', published_at = NULL, updated_at = now()
                    WHERE source_id = :sourceId AND status = 'published'
                    """)
                .param("sourceId", sourceId)
                .update();
        }
        return jdbc.sql("""
                UPDATE products SET status = 'draft', published_at = NULL, updated_at = now()
                WHERE source_id = :sourceId AND status = 'published' AND external_id NOT IN (:seen)
                """)
            .param("sourceId", sourceId)
            .param("seen", List.copyOf(seenExternalIds))
            .update();
    }

    /**
     * Dev size check (ADR-0014): up to {@code count} random Published cards of the source, with
     * their stored sizes. Read-only.
     */
    List<ImportedSample> sampleImported(UUID sourceId, int count) {
        return jdbc.sql("""
                SELECT name, product_url, sizes::text AS sizes
                FROM products
                WHERE source_id = :sourceId AND status = 'published'
                ORDER BY random()
                LIMIT :count
                """)
            .param("sourceId", sourceId)
            .param("count", count)
            .query((rs, rowNum) -> new ImportedSample(rs.getString("name"), rs.getString("product_url"),
                sizesFromJson(rs.getString("sizes"))))
            .list();
    }

    /** The source's Published cards (ADR-0014, addendum 2026-12-02: the cap per source). Read-only. */
    /** Demo import: the photo URL of each of the source's Published cards, by {@code external_id}. */
    java.util.Map<String, String> publishedImportedPhotos(UUID sourceId) {
        java.util.Map<String, String> photos = new java.util.HashMap<>();
        jdbc.sql("""
                SELECT external_id, photo_url FROM products
                WHERE source_id = :sourceId AND status = 'published' AND photo_url IS NOT NULL
                """)
            .param("sourceId", sourceId)
            .query((rs, rowNum) -> photos.put(rs.getString("external_id"), rs.getString("photo_url")))
            .list();
        return photos;
    }

    /** Demo import: the source's Published cards with these {@code external_id}s go to Draft. */
    int hideImported(UUID sourceId, Collection<String> externalIds) {
        if (externalIds.isEmpty()) {
            return 0;
        }
        return jdbc.sql("""
                UPDATE products SET status = 'draft', published_at = NULL, updated_at = now()
                WHERE source_id = :sourceId AND status = 'published' AND external_id IN (:ids)
                """)
            .param("sourceId", sourceId)
            .param("ids", List.copyOf(externalIds))
            .update();
    }

    List<PublishedImport> publishedImported(UUID sourceId) {
        // One row per source product: the colours of a product split by colour ('g:' key) are
        // one product for the cap, under the product's own external_id.
        return jdbc.sql("""
                SELECT DISTINCT ON (product_id) product_id AS external_id, source_page_url, last_synced_at
                FROM (SELECT CASE WHEN model_key LIKE 'g:%' THEN substring(model_key FROM 3) ELSE external_id END
                                 AS product_id,
                             external_id, source_page_url, last_synced_at
                      FROM products
                      WHERE source_id = :sourceId AND status = 'published') AS published
                ORDER BY product_id, (external_id = product_id) DESC, last_synced_at DESC
                """)
            .param("sourceId", sourceId)
            .query((rs, rowNum) -> new PublishedImport(rs.getString("external_id"), rs.getString("source_page_url"),
                Timestamps.instant(rs, "last_synced_at")))
            .list();
    }

    /**
     * The cap per source (ADR-0014, addendum 2026-12-02): of the source's Published cards only the
     * {@code cap} newest stay — the latest {@code published_at} (the cards that came to FULLA last,
     * ties by ID) — the others go to Draft exactly like cards no longer on the site; nothing deleted.
     * One statement, so the count can't change in between. Returns the number of hidden cards.
     */
    int hideImportedOverCap(UUID sourceId, int cap) {
        // Counted by source product: the colours of a product split by colour ('g:' key) are one
        // product, kept or hidden together (its newest colour decides its place).
        return jdbc.sql("""
                WITH published AS (
                    SELECT id, published_at,
                           CASE WHEN model_key LIKE 'g:%' THEN model_key ELSE id::text END AS product_key
                    FROM products
                    WHERE source_id = :sourceId AND status = 'published'
                ), over_cap AS (
                    SELECT product_key FROM published
                    GROUP BY product_key
                    ORDER BY max(published_at) DESC, max(id::text) DESC
                    OFFSET :cap
                )
                UPDATE products SET status = 'draft', published_at = NULL, updated_at = now()
                WHERE id IN (SELECT id FROM published WHERE product_key IN (SELECT product_key FROM over_cap))
                """)
            .param("sourceId", sourceId)
            .param("cap", cap)
            .update();
    }

    /** Dev import command (ADR-0014): how many cards of the source are Published now. Read-only. */
    int countPublishedImported(UUID sourceId) {
        return jdbc.sql("SELECT count(*) FROM products WHERE source_id = :sourceId AND status = 'published'")
            .param("sourceId", sourceId)
            .query(Integer.class)
            .single();
    }

    private static List<ProductSize> sizesFromJson(String json) {
        return json == null ? List.of() : List.of(JSON.readValue(json, ProductSize[].class));
    }

    /**
     * Writes the card's search columns from its stored name, category, colours, material and
     * description (ADR-0025): called after every statement that may change them, in this class
     * only (no trigger). Returns the ID.
     */
    UUID indexed(UUID id) {
        jdbc.sql(ProductSearchIndex.SELECT_SQL + " WHERE id = ?")
            .param(id)
            .query((rs, rowNum) -> {
                ProductSearchIndex.Document doc = ProductSearchIndex.document(rs.getString("name"),
                    rs.getString("category"), rs.getString("colors"), rs.getString("material"),
                    rs.getString("description"));
                return java.util.Map.entry(doc, java.util.Optional.ofNullable(
                    ModelKeys.nameKey(rs.getString("name"), rs.getString("colors"))));
            })
            .optional()
            .ifPresent(entry -> {
                ProductSearchIndex.Document doc = entry.getKey();
                jdbc.sql(ProductSearchIndex.UPDATE_SQL)
                    .param(doc.a()).param(doc.b()).param(doc.c()).param(doc.d()).param(doc.text()).param(id)
                    .update();
                // Colour switching: the 'n:' model key follows the name and colours; a 'g:' key
                // (a source product split by colour) is the import's and stays.
                jdbc.sql("""
                        UPDATE products SET model_key = CAST(:key AS varchar)
                        WHERE id = :id AND (model_key IS NULL OR model_key LIKE 'n:%')
                          AND model_key IS DISTINCT FROM CAST(:key AS varchar)
                        """)
                    .param("key", entry.getValue().orElse(null))
                    .param("id", id)
                    .update();
            });
        return id;
    }

    /**
     * Per brand, the Published cards by gender, brands by name. The brand is named like in the
     * feed: the brand profile, the marketplace or the source brand.
     */
    List<GenderCount> genderCountsByBrand() {
        return jdbc.sql("""
                SELECT COALESCE(bp.name, cs.marketplace_name, sb.name) AS brand_name,
                       count(*) FILTER (WHERE p.gender = 'women') AS women,
                       count(*) FILTER (WHERE p.gender = 'men') AS men,
                       count(*) FILTER (WHERE p.gender = 'unisex') AS unisex
                FROM products p
                LEFT JOIN brand_profiles bp ON bp.brand_id = p.brand_id
                LEFT JOIN source_brands sb ON sb.id = p.source_brand_id
                LEFT JOIN catalog_sources cs ON cs.id = p.source_id
                WHERE p.status = 'published'
                GROUP BY 1
                ORDER BY 1
                """)
            .query((rs, rowNum) -> new GenderCount(rs.getString("brand_name"), rs.getInt("women"),
                rs.getInt("men"), rs.getInt("unisex")))
            .list();
    }

    /** An empty list is stored as NULL, so the feed simply has no block for it. */
    private static String toJson(List<?> values) {
        return values == null || values.isEmpty() ? null : JSON.writeValueAsString(values);
    }

    private static ProductCard mapRow(ResultSet rs, int rowNum) throws SQLException {
        return new ProductCard(
            rs.getObject("id", UUID.class),
            rs.getObject("brand_id", UUID.class),
            rs.getString("name"),
            rs.getString("brand_name"),
            rs.getInt("price_uah"),
            rs.getObject("photo_image_id", UUID.class),
            rs.getString("photo_url"),
            rs.getString("product_url"),
            ProductStatus.fromColumn(rs.getString("status")),
            Timestamps.instant(rs, "published_at"),
            Timestamps.instant(rs, "first_published_at"),
            Timestamps.instant(rs, "created_at"),
            Timestamps.instant(rs, "updated_at"),
            rs.getString("source_url"),
            editedFields(rs.getString("edited_fields")),
            Timestamps.instant(rs, "missing_since"),
            ProductCategory.fromColumn(rs.getString("category")),
            ProductGender.fromColumn(rs.getString("gender")),
            rs.getString("import_kind"),
            (Integer) rs.getObject("old_price_uah"),
            Timestamps.instant(rs, "sale_ends_at"));
    }

    private static List<String> editedFields(String joined) {
        return joined == null || joined.isEmpty() ? List.of() : List.of(joined.split(","));
    }

    /**
     * A Published card's name and photo, for the virtual try-on (ADR-0030); empty for an unknown
     * or Draft card.
     */
    Optional<PublishedPhoto> publishedPhoto(UUID id) {
        return jdbc.sql("""
                SELECT id, name, category, material, photo_image_id, photo_url,
                       (SELECT COALESCE(c ->> 'name', c #>> '{}')
                        FROM jsonb_array_elements(CASE WHEN jsonb_typeof(colors) = 'array' THEN colors
                                                       ELSE '[]'::jsonb END) WITH ORDINALITY AS e(c, i)
                        ORDER BY i LIMIT 1) AS first_color
                FROM products
                WHERE id = :id AND status = 'published'
                """)
            .param("id", id)
            .query((rs, n) -> new PublishedPhoto(rs.getObject("id", UUID.class), rs.getString("name"),
                rs.getString("category"), rs.getString("first_color"), rs.getString("material"),
                rs.getObject("photo_image_id", UUID.class), rs.getString("photo_url")))
            .optional();
    }
}
