package ua.fulla.tryon;

import java.time.Instant;
import java.util.Optional;
import java.util.UUID;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Repository;
import ua.fulla.common.Timestamps;

/**
 * SQL of {@code buyer_subscriptions} and {@code buyer_try_on_photos} (ADR-0030). Every query
 * is keyed by the buyer of the session.
 */
@Repository
class PlusRepository {

    /** The buyer's subscription row; {@code canceledAt} null = active. */
    record Subscription(boolean active, boolean demo, Instant startedAt) {}

    /** The private photo: its bytes and type, and when it was uploaded. */
    record Photo(String contentType, byte[] bytes, Instant uploadedAt) {}

    private final JdbcClient jdbc;

    PlusRepository(JdbcClient jdbc) {
        this.jdbc = jdbc;
    }

    Optional<Subscription> subscription(UUID buyerId) {
        return jdbc.sql("SELECT status, demo, started_at FROM buyer_subscriptions WHERE buyer_id = :buyer")
            .param("buyer", buyerId)
            .query((rs, n) -> new Subscription("active".equals(rs.getString("status")), rs.getBoolean("demo"),
                Timestamps.instant(rs, "started_at")))
            .optional();
    }

    /** Active from now; already active stays as it was (a repeated click changes nothing). */
    void subscribe(UUID buyerId) {
        jdbc.sql("""
                INSERT INTO buyer_subscriptions (buyer_id, plan, status, demo)
                VALUES (:buyer, 'plus', 'active', true)
                ON CONFLICT (buyer_id) DO UPDATE SET
                    status = 'active',
                    started_at = CASE WHEN buyer_subscriptions.status = 'active'
                        THEN buyer_subscriptions.started_at ELSE now() END,
                    canceled_at = NULL,
                    updated_at = now()
                """)
            .param("buyer", buyerId)
            .update();
    }

    /** Cancels an active subscription; nothing to cancel = nothing changes. */
    void cancel(UUID buyerId) {
        jdbc.sql("""
                UPDATE buyer_subscriptions
                SET status = 'canceled', canceled_at = now(), updated_at = now()
                WHERE buyer_id = :buyer AND status = 'active'
                """)
            .param("buyer", buyerId)
            .update();
    }

    /** When the buyer's photo was uploaded; empty = no photo. Does not load the bytes. */
    Optional<Instant> photoUploadedAt(UUID buyerId) {
        return jdbc.sql("SELECT uploaded_at FROM buyer_try_on_photos WHERE buyer_id = :buyer")
            .param("buyer", buyerId)
            .query((rs, n) -> Timestamps.instant(rs, "uploaded_at"))
            .optional();
    }

    Optional<Photo> photo(UUID buyerId) {
        return jdbc.sql("SELECT content_type, bytes, uploaded_at FROM buyer_try_on_photos WHERE buyer_id = :buyer")
            .param("buyer", buyerId)
            .query((rs, n) -> new Photo(rs.getString("content_type"), rs.getBytes("bytes"),
                Timestamps.instant(rs, "uploaded_at")))
            .optional();
    }

    /** Stores the photo, replacing the previous one, with the consent text shown to the buyer. */
    Instant savePhoto(UUID buyerId, String contentType, byte[] bytes, String consentText) {
        return jdbc.sql("""
                INSERT INTO buyer_try_on_photos
                    (buyer_id, content_type, size_bytes, bytes, consent_text, consented_at, uploaded_at)
                VALUES (:buyer, :type, :size, :bytes, :consent, now(), now())
                ON CONFLICT (buyer_id) DO UPDATE SET
                    content_type = EXCLUDED.content_type,
                    size_bytes = EXCLUDED.size_bytes,
                    bytes = EXCLUDED.bytes,
                    consent_text = EXCLUDED.consent_text,
                    consented_at = EXCLUDED.consented_at,
                    uploaded_at = EXCLUDED.uploaded_at
                RETURNING uploaded_at
                """)
            .param("buyer", buyerId)
            .param("type", contentType)
            .param("size", bytes.length)
            .param("bytes", bytes)
            .param("consent", consentText)
            .query((rs, n) -> Timestamps.instant(rs, "uploaded_at"))
            .single();
    }

    /**
     * Deletes the photo for real (ADR-0030: the buyer's right to remove it at any time, so no
     * soft delete). Returns whether there was one.
     */
    boolean deletePhoto(UUID buyerId) {
        return jdbc.sql("DELETE FROM buyer_try_on_photos WHERE buyer_id = :buyer")
            .param("buyer", buyerId)
            .update() > 0;
    }
}
