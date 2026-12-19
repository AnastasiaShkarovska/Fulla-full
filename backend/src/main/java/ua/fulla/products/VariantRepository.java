package ua.fulla.products;

import java.sql.ResultSet;
import java.sql.SQLException;
import java.util.Collection;
import java.util.List;
import java.util.Optional;
import java.util.UUID;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Repository;
import ua.fulla.payments.PaymentCapability;

/** SQL of {@code product_variants} (ADR-0029). No DELETE: a removed variant becomes inactive. */
@Repository
class VariantRepository {

    /** One size of {@code products.sizes}, in site order. */
    record SizeEntry(String label, boolean available) {}

    private static final String SELECT_VARIANT = """
        SELECT id, product_id, size_label, color, sku, stock, active, position, managed_by
        FROM product_variants
        """;

    private final JdbcClient jdbc;

    VariantRepository(JdbcClient jdbc) {
        this.jdbc = jdbc;
    }

    List<ProductVariant> list(UUID productId) {
        return jdbc.sql(SELECT_VARIANT + " WHERE product_id = :product ORDER BY position, size_label")
            .param("product", productId)
            .query(VariantRepository::variant)
            .list();
    }

    boolean hasBrandVariants(UUID productId) {
        return jdbc.sql("SELECT EXISTS (SELECT 1 FROM product_variants WHERE product_id = :p AND managed_by = 'brand')")
            .param("p", productId)
            .query(Boolean.class)
            .single();
    }

    /** The sizes an import stored on the card ({@code products.sizes}), labels trimmed to 40 characters. */
    List<SizeEntry> sizeEntries(UUID productId) {
        return jdbc.sql("""
                SELECT left(btrim(s.value->>'label'), 40) AS label,
                       COALESCE((s.value->>'available')::boolean, true) AS available
                FROM products p
                CROSS JOIN LATERAL jsonb_array_elements(COALESCE(p.sizes, '[]'::jsonb)) WITH ORDINALITY AS s(value, ord)
                WHERE p.id = :id AND jsonb_typeof(s.value) = 'object'
                  AND btrim(COALESCE(s.value->>'label', '')) <> ''
                ORDER BY s.ord
                """)
            .param("id", productId)
            .query((rs, n) -> new SizeEntry(rs.getString("label"), rs.getBoolean("available")))
            .list();
    }

    /** Is the card Published (anyone may see its sizes). */
    boolean isPublished(UUID productId) {
        return jdbc.sql("SELECT EXISTS (SELECT 1 FROM products WHERE id = :id AND status = 'published')")
            .param("id", productId)
            .query(Boolean.class)
            .single();
    }

    /** INV-07: the brand's own card; another brand's card looks unknown. */
    boolean isOwnedBy(UUID productId, UUID brandId) {
        return jdbc.sql("SELECT EXISTS (SELECT 1 FROM products WHERE id = :id AND brand_id = :brand)")
            .param("id", productId)
            .param("brand", brandId)
            .query(Boolean.class)
            .single();
    }

    void insertFromSizes(UUID productId, String label, boolean active, int position) {
        jdbc.sql("""
                INSERT INTO product_variants (product_id, size_label, active, position, managed_by)
                VALUES (:product, :label, :active, :position, 'sizes')
                ON CONFLICT (product_id, size_label, color) DO NOTHING
                """)
            .param("product", productId)
            .param("label", label)
            .param("active", active)
            .param("position", position)
            .update();
    }

    /** Only touches variants still derived from the sizes: never the brand's own ones. */
    void updateFromSizes(UUID variantId, boolean active, int position) {
        jdbc.sql("""
                UPDATE product_variants SET active = :active, position = :position, updated_at = now()
                WHERE id = :id AND managed_by = 'sizes'
                """)
            .param("id", variantId)
            .param("active", active)
            .param("position", position)
            .update();
    }

    /** Before the brand's list is applied: frees every SKU of the card (SKUs may be swapped). */
    void clearSkus(UUID productId) {
        jdbc.sql("UPDATE product_variants SET sku = NULL WHERE product_id = :p AND sku IS NOT NULL")
            .param("p", productId)
            .update();
    }

    void updateByBrand(UUID variantId, String sku, Integer stock, boolean active, int position) {
        jdbc.sql("""
                UPDATE product_variants
                SET sku = :sku, stock = :stock, active = :active, position = :position,
                    managed_by = 'brand', updated_at = now()
                WHERE id = :id
                """)
            .param("id", variantId)
            .param("sku", sku)
            .param("stock", stock)
            .param("active", active)
            .param("position", position)
            .update();
    }

    void insertByBrand(UUID productId, String size, String color, String sku, Integer stock, int position) {
        jdbc.sql("""
                INSERT INTO product_variants (product_id, size_label, color, sku, stock, active, position, managed_by)
                VALUES (:product, :size, :color, :sku, :stock, true, :position, 'brand')
                """)
            .param("product", productId)
            .param("size", size)
            .param("color", color)
            .param("sku", sku)
            .param("stock", stock)
            .param("position", position)
            .update();
    }

    /**
     * Takes {@code quantity} items of a variant, in one statement (ADR-0009): 0 rows when there
     * are not enough. An unknown stock (NULL) stays NULL and always succeeds.
     */
    boolean take(UUID variantId, int quantity) {
        return jdbc.sql("""
                UPDATE product_variants SET stock = stock - :q, updated_at = now()
                WHERE id = :id AND active AND (stock IS NULL OR stock >= :q)
                """)
            .param("id", variantId)
            .param("q", quantity)
            .update() == 1;
    }

    /** Gives items back (a released reservation, a cancelled order). */
    void giveBack(UUID variantId, int quantity) {
        jdbc.sql("""
                UPDATE product_variants SET stock = LEAST(stock + :q, 100000), updated_at = now()
                WHERE id = :id AND stock IS NOT NULL
                """)
            .param("id", variantId)
            .param("q", quantity)
            .update();
    }

    /** {@code demoImport}: the dev demo's imported cards may be bought too (CheckoutProperties). */
    List<VariantOffer> offers(Collection<UUID> variantIds, boolean demoImport) {
        if (variantIds.isEmpty()) {
            return List.of();
        }
        return jdbc.sql("""
                SELECT v.id AS variant_id, p.id AS product_id, p.brand_id,
                       COALESCE(bp.name, cs.marketplace_name, sb.name) AS brand_name,
                       p.name, %s AS price_uah, %s AS old_price_uah, p.photo_image_id, p.photo_url, p.product_url,
                       v.size_label, v.color, v.sku, v.stock,
                       (v.active AND p.status = 'published' AND p.missing_since IS NULL
                        AND ((p.brand_id IS NOT NULL AND bp.consent_given_at IS NOT NULL)
                             OR (:demoImport AND p.brand_id IS NULL AND p.source_id IS NOT NULL))) AS purchasable
                FROM product_variants v
                JOIN products p ON p.id = v.product_id
                LEFT JOIN brand_profiles bp ON bp.brand_id = p.brand_id
                LEFT JOIN source_brands sb ON sb.id = p.source_brand_id
                LEFT JOIN catalog_sources cs ON cs.id = p.source_id
                WHERE v.id = ANY(:ids)
                """.formatted(Sale.priceSql("p"), Sale.oldPriceSql("p")))
            .param("ids", variantIds.toArray(new UUID[0]))
            .param("demoImport", demoImport)
            .query((rs, n) -> new VariantOffer(
                rs.getObject("variant_id", UUID.class),
                rs.getObject("product_id", UUID.class),
                rs.getObject("brand_id", UUID.class),
                rs.getString("brand_name"),
                rs.getString("name"),
                rs.getInt("price_uah"),
                photoUrl(rs),
                rs.getString("product_url"),
                rs.getString("size_label"),
                rs.getString("color"),
                rs.getString("sku"),
                (Integer) rs.getObject("stock"),
                rs.getBoolean("purchasable"),
                (Integer) rs.getObject("old_price_uah"),
                PaymentCapability.NONE))
            .list();
    }

    /** What decides why a cart line can't be ordered (cart.CartService); unknown IDs left out. */
    List<VariantAvailability> availability(Collection<UUID> variantIds, boolean demoImport) {
        if (variantIds.isEmpty()) {
            return List.of();
        }
        return jdbc.sql("""
                SELECT v.id, v.active,
                       (p.status = 'published' AND p.missing_since IS NULL) AS listed,
                       ((p.brand_id IS NOT NULL AND bp.consent_given_at IS NOT NULL)
                        OR (:demoImport AND p.brand_id IS NULL AND p.source_id IS NOT NULL)) AS brand_accepts,
                       EXISTS (SELECT 1 FROM product_variants o
                               WHERE o.product_id = p.id AND o.color = v.color AND o.active
                                 AND (o.stock IS NULL OR o.stock > 0)) AS color_in_stock,
                       EXISTS (SELECT 1 FROM product_variants o
                               WHERE o.product_id = p.id AND o.active
                                 AND (o.stock IS NULL OR o.stock > 0)) AS product_in_stock
                FROM product_variants v
                JOIN products p ON p.id = v.product_id
                LEFT JOIN brand_profiles bp ON bp.brand_id = p.brand_id
                WHERE v.id = ANY(:ids)
                """)
            .param("ids", variantIds.toArray(new UUID[0]))
            .param("demoImport", demoImport)
            .query((rs, n) -> new VariantAvailability(
                rs.getObject("id", UUID.class),
                rs.getBoolean("active"),
                rs.getBoolean("listed"),
                rs.getBoolean("brand_accepts"),
                rs.getBoolean("color_in_stock"),
                rs.getBoolean("product_in_stock")))
            .list();
    }

    /** The brand account of a card; empty for a demo-import card (no account). */
    java.util.Optional<UUID> brandOf(UUID productId) {
        return jdbc.sql("SELECT brand_id FROM products WHERE id = :id AND brand_id IS NOT NULL")
            .param("id", productId).query(UUID.class).optional();
    }

    /**
     * Is the card one a buyer could buy on FULLA (for the «В кошик» button). {@code demoImport}
     * (dev demo only): also a Published card of the demo import with a size in stock.
     */
    boolean isPurchasableProduct(UUID productId, boolean demoImport) {
        return jdbc.sql("""
                SELECT EXISTS (
                    SELECT 1 FROM products p LEFT JOIN brand_profiles bp ON bp.brand_id = p.brand_id
                    WHERE p.id = :id AND p.status = 'published' AND p.missing_since IS NULL
                      AND ((p.brand_id IS NOT NULL AND bp.consent_given_at IS NOT NULL)
                           OR (:demoImport AND p.brand_id IS NULL AND p.source_id IS NOT NULL
                               AND EXISTS (
                                   SELECT 1 FROM jsonb_array_elements(
                                       CASE WHEN jsonb_typeof(p.sizes) = 'array' THEN p.sizes ELSE '[]'::jsonb END) s(value)
                                   WHERE jsonb_typeof(s.value) = 'object'
                                     AND btrim(COALESCE(s.value->>'label', '')) <> ''
                                     AND COALESCE((s.value->>'available')::boolean, true)))))
                """)
            .param("id", productId)
            .param("demoImport", demoImport)
            .query(Boolean.class)
            .single();
    }

    Optional<ProductVariant> find(UUID variantId) {
        return jdbc.sql(SELECT_VARIANT + " WHERE id = :id").param("id", variantId)
            .query(VariantRepository::variant).optional();
    }

    private static String photoUrl(ResultSet rs) throws SQLException {
        UUID imageId = rs.getObject("photo_image_id", UUID.class);
        return imageId != null ? "/api/images/" + imageId : rs.getString("photo_url");
    }

    private static ProductVariant variant(ResultSet rs, int rowNum) throws SQLException {
        return new ProductVariant(
            rs.getObject("id", UUID.class),
            rs.getObject("product_id", UUID.class),
            rs.getString("size_label"),
            rs.getString("color"),
            rs.getString("sku"),
            (Integer) rs.getObject("stock"),
            rs.getBoolean("active"),
            rs.getInt("position"),
            rs.getString("managed_by"));
    }
}
