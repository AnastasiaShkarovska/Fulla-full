package ua.fulla.payments;

import java.sql.ResultSet;
import java.sql.SQLException;
import java.sql.Timestamp;
import java.time.Instant;
import java.util.Collection;
import java.util.HashMap;
import java.util.Map;
import java.util.Optional;
import java.util.UUID;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Repository;

/** SQL of {@code brand_payment_settings} (ADR-0033). Every query is by the brand's own ID. */
@Repository
class BrandPaymentSettingsRepository {

    record Row(UUID brandId, String publicKey, String privateKeyEncrypted, boolean sandbox, boolean codEnabled,
            Instant verifiedAt, Instant verifyFailedAt, Instant updatedAt) {}

    /** What a brand can take: cards (verified keys) and cash on delivery. */
    record Capability(boolean verified, boolean codEnabled) {}

    private final JdbcClient jdbc;

    BrandPaymentSettingsRepository(JdbcClient jdbc) {
        this.jdbc = jdbc;
    }

    Optional<Row> find(UUID brandId) {
        return jdbc.sql("""
                SELECT brand_id, public_key, private_key_encrypted, sandbox, cod_enabled, verified_at,
                       verify_failed_at, updated_at
                FROM brand_payment_settings WHERE brand_id = :brand
                """)
            .param("brand", brandId).query(BrandPaymentSettingsRepository::row).optional();
    }

    /**
     * One upsert. New keys ({@code keysChanged}) clear the result of the last check; the switches
     * alone keep it.
     */
    void save(UUID brandId, String publicKey, String privateKeyEncrypted, boolean sandbox, boolean codEnabled,
            boolean keysChanged) {
        jdbc.sql("""
                INSERT INTO brand_payment_settings (brand_id, public_key, private_key_encrypted, sandbox, cod_enabled)
                VALUES (:brand, :pub, :priv, :sandbox, :cod)
                ON CONFLICT (brand_id) DO UPDATE SET
                    public_key = EXCLUDED.public_key,
                    private_key_encrypted = EXCLUDED.private_key_encrypted,
                    sandbox = EXCLUDED.sandbox,
                    cod_enabled = EXCLUDED.cod_enabled,
                    verified_at = CASE WHEN :changed THEN NULL ELSE brand_payment_settings.verified_at END,
                    verify_failed_at = CASE WHEN :changed THEN NULL ELSE brand_payment_settings.verify_failed_at END,
                    updated_at = now()
                """)
            .param("brand", brandId).param("pub", publicKey).param("priv", privateKeyEncrypted)
            .param("sandbox", sandbox).param("cod", codEnabled).param("changed", keysChanged)
            .update();
    }

    /**
     * The result of «Перевірити ключі», only if the keys are still those that were checked (the
     * brand may have saved new ones meanwhile). false = they changed: nothing is written.
     */
    boolean recordCheck(UUID brandId, String publicKey, String privateKeyEncrypted, boolean valid) {
        return jdbc.sql("""
                UPDATE brand_payment_settings SET
                    verified_at = CASE WHEN :valid THEN now() END,
                    verify_failed_at = CASE WHEN :valid THEN NULL ELSE now() END,
                    updated_at = now()
                WHERE brand_id = :brand AND public_key = :pub AND private_key_encrypted = :priv
                """)
            .param("brand", brandId).param("pub", publicKey).param("priv", privateKeyEncrypted)
            .param("valid", valid)
            .update() == 1;
    }

    /** The brands that have a row; a brand without one can take nothing. */
    Map<UUID, Capability> capabilities(Collection<UUID> brandIds) {
        Map<UUID, Capability> result = new HashMap<>();
        if (brandIds.isEmpty()) {
            return result;
        }
        jdbc.sql("""
                SELECT brand_id, verified_at IS NOT NULL AS verified, cod_enabled
                FROM brand_payment_settings WHERE brand_id IN (:ids)
                """)
            .param("ids", brandIds)
            .query((rs, n) -> Map.entry(rs.getObject("brand_id", UUID.class),
                new Capability(rs.getBoolean("verified"), rs.getBoolean("cod_enabled"))))
            .list()
            .forEach(e -> result.put(e.getKey(), e.getValue()));
        return result;
    }

    private static Row row(ResultSet rs, int n) throws SQLException {
        return new Row(rs.getObject("brand_id", UUID.class), rs.getString("public_key"),
            rs.getString("private_key_encrypted"), rs.getBoolean("sandbox"), rs.getBoolean("cod_enabled"),
            instant(rs, "verified_at"), instant(rs, "verify_failed_at"), instant(rs, "updated_at"));
    }

    private static Instant instant(ResultSet rs, String column) throws SQLException {
        Timestamp value = rs.getTimestamp(column);
        return value == null ? null : value.toInstant();
    }
}
