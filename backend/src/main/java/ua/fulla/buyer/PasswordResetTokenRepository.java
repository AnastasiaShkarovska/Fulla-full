package ua.fulla.buyer;

import java.time.Duration;
import java.util.Optional;
import java.util.UUID;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Repository;

/**
 * SQL for {@code buyer_password_reset_tokens} (data-model.md §2.9, ADR-0026). Only token hashes
 * are stored; rows are never deleted, a link that is used or replaced gets {@code used_at}.
 */
@Repository
class PasswordResetTokenRepository {

    private final JdbcClient jdbc;

    PasswordResetTokenRepository(JdbcClient jdbc) {
        this.jdbc = jdbc;
    }

    /** A new link of the buyer, valid for {@code ttl} from now (database time). */
    void insert(UUID buyerId, String tokenHash, Duration ttl) {
        jdbc.sql("""
                INSERT INTO buyer_password_reset_tokens (buyer_id, token_hash, expires_at)
                VALUES (:buyerId, :tokenHash, now() + make_interval(secs => :ttlSeconds))
                """)
            .param("buyerId", buyerId)
            .param("tokenHash", tokenHash)
            .param("ttlSeconds", ttl.toSeconds())
            .update();
    }

    /** Ends every open link of the buyer (a newer link is asked for, or the password was reset). */
    void endOpen(UUID buyerId) {
        jdbc.sql("UPDATE buyer_password_reset_tokens SET used_at = now() WHERE buyer_id = :buyerId AND used_at IS NULL")
            .param("buyerId", buyerId)
            .update();
    }

    /**
     * Uses the link in one conditional UPDATE (T-1 style, never check-then-update): only an unused,
     * unexpired token is marked used, so two parallel resets with one link can't both pass.
     * Returns the buyer, or empty for an unknown, expired or used token.
     */
    Optional<UUID> use(String tokenHash) {
        return jdbc.sql("""
                UPDATE buyer_password_reset_tokens SET used_at = now()
                WHERE token_hash = :tokenHash AND used_at IS NULL AND expires_at > now()
                RETURNING buyer_id
                """)
            .param("tokenHash", tokenHash)
            .query(UUID.class)
            .optional();
    }
}
