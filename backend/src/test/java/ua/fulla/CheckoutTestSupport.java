package ua.fulla;

import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.authentication;

import java.util.List;
import java.util.UUID;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.core.authority.SimpleGrantedAuthority;
import org.springframework.test.web.servlet.request.RequestPostProcessor;
import ua.fulla.common.SessionAccount;
import ua.fulla.common.SessionAccount.AccountType;

/** Test data of the checkout (ADR-0029): brands, cards, variants and logged-in principals. */
public final class CheckoutTestSupport {

    private CheckoutTestSupport() {}

    /**
     * A brand account with a name and the consent (it may publish) that takes cash on delivery
     * (ADR-0033: {@code cod_enabled}); cards with the fake provider of the tests.
     */
    public static UUID brand(JdbcClient jdbc, String name) {
        UUID id = brandWithoutPayments(jdbc, name);
        jdbc.sql("INSERT INTO brand_payment_settings (brand_id, cod_enabled) VALUES (:id, true)")
            .param("id", id).update();
        return id;
    }

    /** A brand that has not set up payments at all (no keys, no COD). */
    public static UUID brandWithoutPayments(JdbcClient jdbc, String name) {
        UUID id = jdbc.sql("INSERT INTO brand_accounts (email, password_hash) VALUES (:email, 'x') RETURNING id")
            .param("email", "brand-" + UUID.randomUUID() + "@example.com").query(UUID.class).single();
        jdbc.sql("""
                INSERT INTO brand_profiles (brand_id, name, consent_given_at, consent_text)
                VALUES (:id, :name, now(), 'test consent')
                """)
            .param("id", id).param("name", name).update();
        return id;
    }

    public static UUID buyer(JdbcClient jdbc) {
        return jdbc.sql("""
                INSERT INTO buyer_accounts (email, password_hash, display_name)
                VALUES (:email, 'x', 'Софія') RETURNING id
                """)
            .param("email", "buyer-" + UUID.randomUUID() + "@example.com").query(UUID.class).single();
    }

    /** A Published card of the brand with the given sizes ({@code products.sizes}). */
    public static UUID publishedProduct(JdbcClient jdbc, UUID brandId, String name, int priceUah, String sizesJson) {
        return jdbc.sql("""
                INSERT INTO products (brand_id, name, price_uah, photo_url, product_url, status, published_at, sizes)
                VALUES (:brand, :name, :price, 'https://example.com/p.jpg', 'https://example.com/p', 'published',
                        now(), CAST(:sizes AS jsonb))
                RETURNING id
                """)
            .param("brand", brandId).param("name", name).param("price", priceUah).param("sizes", sizesJson)
            .query(UUID.class).single();
    }

    /**
     * A Published card of the demo import (ADR-0014): no brand account ({@code brand_id} null),
     * a source and a source brand, with the given sizes ({@code products.sizes}).
     */
    public static UUID importedProduct(JdbcClient jdbc, String brandName, String name, int priceUah, String sizesJson) {
        String code = "src-" + UUID.randomUUID().toString().substring(0, 8);
        UUID source = jdbc.sql("INSERT INTO catalog_sources (code, base_url) VALUES (:code, :url) RETURNING id")
            .param("code", code).param("url", "https://" + code + ".example.com").query(UUID.class).single();
        UUID sourceBrand = jdbc.sql("INSERT INTO source_brands (source_id, name) VALUES (:s, :name) RETURNING id")
            .param("s", source).param("name", brandName).query(UUID.class).single();
        return jdbc.sql("""
                INSERT INTO products (name, price_uah, photo_url, product_url, status, published_at, sizes,
                                      source_id, source_brand_id, external_id, last_synced_at)
                VALUES (:name, :price, 'https://example.com/i.jpg', 'https://example.com/i', 'published', now(),
                        CAST(:sizes AS jsonb), :s, :b, :e, now())
                RETURNING id
                """)
            .param("name", name).param("price", priceUah).param("sizes", sizesJson)
            .param("s", source).param("b", sourceBrand).param("e", UUID.randomUUID().toString())
            .query(UUID.class).single();
    }

    /** A variant managed by the brand with a known (or null) stock. */
    public static UUID variant(JdbcClient jdbc, UUID productId, String size, Integer stock) {
        return jdbc.sql("""
                INSERT INTO product_variants (product_id, size_label, stock, managed_by)
                VALUES (:p, :size, :stock, 'brand') RETURNING id
                """)
            .param("p", productId).param("size", size).param("stock", stock).query(UUID.class).single();
    }

    public static Integer stock(JdbcClient jdbc, UUID variantId) {
        int value = jdbc.sql("SELECT COALESCE(stock, -1) FROM product_variants WHERE id = :id").param("id", variantId)
            .query(Integer.class).single();
        return value < 0 ? null : value;
    }

    public static RequestPostProcessor asBrand(UUID brandId) {
        return as(AccountType.BRAND, brandId);
    }

    public static RequestPostProcessor asBuyer(UUID buyerId) {
        return as(AccountType.BUYER, buyerId);
    }

    private static RequestPostProcessor as(AccountType type, UUID id) {
        var account = new SessionAccount(type, id, type.name().toLowerCase() + "@example.com");
        return authentication(UsernamePasswordAuthenticationToken.authenticated(
            account, null, List.of(new SimpleGrantedAuthority("ROLE_" + type.name()))));
    }
}
