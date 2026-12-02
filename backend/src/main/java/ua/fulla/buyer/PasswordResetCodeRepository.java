package ua.fulla.buyer;

import java.time.Duration;
import java.util.Optional;
import java.util.UUID;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Repository;

/**
 * SQL for {@code buyer_password_reset_codes} (data-model.md §2.9). Only BCrypt hashes of the codes
 * are stored; rows are never deleted, a code that is used or replaced gets {@code used_at}.
 */
@Repository
class PasswordResetCodeRepository {

    /** After this many wrong codes the code no longer works. */
    static final int MAX_FAILED_ATTEMPTS = 5;

    /** The buyer's open code: unused, unexpired, fewer than 5 wrong tries. */
    record OpenCode(UUID id, String codeHash) {}

    private final JdbcClient jdbc;

    PasswordResetCodeRepository(JdbcClient jdbc) {
        this.jdbc = jdbc;
    }

    /** A new code of the buyer, valid for {@code ttl} from now (database time). */
    void insert(UUID buyerId, String codeHash, Duration ttl) {
        jdbc.sql("""
                INSERT INTO buyer_password_reset_codes (buyer_id, code_hash, expires_at)
                VALUES (:buyerId, :codeHash, now() + make_interval(secs => :ttlSeconds))
                """)
            .param("buyerId", buyerId)
            .param("codeHash", codeHash)
            .param("ttlSeconds", ttl.toSeconds())
            .update();
    }

    /** Ends every open code of the buyer (a newer code is asked for, or the password was reset). */
    void endOpen(UUID buyerId) {
        jdbc.sql("UPDATE buyer_password_reset_codes SET used_at = now() WHERE buyer_id = :buyerId AND used_at IS NULL")
            .param("buyerId", buyerId)
            .update();
    }

    /**
     * The buyer's open code, locked until the end of the transaction ({@code FOR UPDATE}): two
     * parallel confirms with one code wait for each other, and the second no longer finds it.
     */
    Optional<OpenCode> lockOpen(UUID buyerId) {
        return jdbc.sql("""
                SELECT id, code_hash FROM buyer_password_reset_codes
                WHERE buyer_id = :buyerId AND used_at IS NULL AND expires_at > now()
                  AND failed_attempts < :maxFailed
                ORDER BY created_at DESC
                LIMIT 1
                FOR UPDATE
                """)
            .param("buyerId", buyerId)
            .param("maxFailed", MAX_FAILED_ATTEMPTS)
            .query((rs, rowNum) -> new OpenCode(rs.getObject("id", UUID.class), rs.getString("code_hash")))
            .optional();
    }

    /** One more wrong try; the fifth one makes the code unusable (lockOpen skips it). */
    void countFailure(UUID codeId) {
        jdbc.sql("UPDATE buyer_password_reset_codes SET failed_attempts = failed_attempts + 1 WHERE id = :id")
            .param("id", codeId)
            .update();
    }

    /** The code worked: it can't be used again. */
    void markUsed(UUID codeId) {
        jdbc.sql("UPDATE buyer_password_reset_codes SET used_at = now() WHERE id = :id")
            .param("id", codeId)
            .update();
    }
}
