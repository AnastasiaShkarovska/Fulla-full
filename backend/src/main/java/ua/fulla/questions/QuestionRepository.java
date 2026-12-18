package ua.fulla.questions;

import java.sql.ResultSet;
import java.sql.SQLException;
import java.sql.Timestamp;
import java.time.Instant;
import java.util.List;
import java.util.Locale;
import java.util.Optional;
import java.util.UUID;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Repository;
import ua.fulla.common.Timestamps;
import ua.fulla.questions.QuestionValues.Author;
import ua.fulla.questions.QuestionValues.Status;
import ua.fulla.questions.QuestionValues.Topic;
import ua.fulla.questions.QuestionViews.ProductRef;
import ua.fulla.questions.QuestionViews.QaItem;
import ua.fulla.questions.QuestionViews.ReportedMessage;
import ua.fulla.questions.QuestionViews.Report;

/**
 * SQL of the question tables (ADR-0035). Every read and write of a thread is filtered by the
 * buyer or the brand of the session (INV-07): another account's thread is simply not found.
 */
@Repository
class QuestionRepository {

    /**
     * Who may see a thread: the buyer (buyer_id) or the brand (brand_id). The column name is a
     * constant of this class, never request input.
     */
    record Scope(Author side, UUID owner) {

        static Scope buyer(UUID id) {
            return new Scope(Author.BUYER, id);
        }

        static Scope brand(UUID id) {
            return new Scope(Author.BRAND, id);
        }

        String sql(String alias) {
            return alias + (side == Author.BUYER ? ".buyer_id" : ".brand_id") + " = :owner";
        }
    }

    /** A thread's row with its product, for both sides. */
    record QuestionRow(UUID id, UUID productId, UUID brandId, UUID buyerId, Topic topic, Status status,
            boolean isPublic, boolean buyerUnread, Instant waitingSince, Instant createdAt, Instant updatedAt,
            ProductRef product, String buyerName) {}

    record MessageRow(UUID id, Author author, String text, Instant hiddenAt, Instant createdAt,
            boolean reportedByReader) {}

    record SummaryRow(QuestionRow question, String lastText, Author lastAuthor, Instant lastHiddenAt,
            int messagesCount) {}

    /** The parties of a thread, for the demo mail. */
    record Parties(String brandEmail, String buyerEmail, String brandName, String productName) {}

    /** A message with the thread it belongs to (for a report's access check). */
    record MessageOwner(UUID messageId, Author author, UUID questionId) {}

    private final JdbcClient jdbc;

    QuestionRepository(JdbcClient jdbc) {
        this.jdbc = jdbc;
    }

    /* ---------- Products ---------- */

    /** The brand of a published product, or empty (unknown, draft). */
    Optional<UUID> brandOfPublished(UUID productId) {
        return jdbc.sql("SELECT brand_id FROM products WHERE id = :id AND status = 'published'")
            .param("id", productId).query(UUID.class).optional();
    }

    /* ---------- Writes ---------- */

    UUID insertQuestion(UUID productId, UUID brandId, UUID buyerId, Topic topic) {
        return jdbc.sql("""
                INSERT INTO product_questions (product_id, brand_id, buyer_id, topic, status, waiting_since)
                VALUES (:product, :brand, :buyer, :topic, 'open', now())
                RETURNING id
                """)
            .param("product", productId).param("brand", brandId).param("buyer", buyerId)
            .param("topic", topic.db()).query(UUID.class).single();
    }

    void insertMessage(UUID questionId, Author author, String text) {
        jdbc.sql("INSERT INTO question_messages (question_id, author_type, text) VALUES (:q, :author, :text)")
            .param("q", questionId).param("author", author.db()).param("text", text).update();
    }

    /** The buyer writes again: ANSWERED → OPEN (the wait starts now), OPEN stays OPEN. */
    boolean buyerFollowUp(UUID buyerId, UUID questionId) {
        return jdbc.sql("""
                UPDATE product_questions
                SET status = 'open', waiting_since = COALESCE(waiting_since, now()), updated_at = now()
                WHERE id = :id AND buyer_id = :owner AND status IN ('open', 'answered')
                """)
            .param("id", questionId).param("owner", buyerId).update() == 1;
    }

    /** The brand answers: OPEN/ANSWERED → ANSWERED, the buyer has something new to read. */
    boolean brandAnswer(UUID brandId, UUID questionId) {
        return jdbc.sql("""
                UPDATE product_questions
                SET status = 'answered', waiting_since = NULL, buyer_unread = true, updated_at = now()
                WHERE id = :id AND brand_id = :owner AND status IN ('open', 'answered')
                """)
            .param("id", questionId).param("owner", brandId).update() == 1;
    }

    /** «Закрити»: OPEN/ANSWERED → CLOSED. */
    boolean close(UUID brandId, UUID questionId) {
        return jdbc.sql("""
                UPDATE product_questions
                SET status = 'closed', waiting_since = NULL, updated_at = now()
                WHERE id = :id AND brand_id = :owner AND status IN ('open', 'answered')
                """)
            .param("id", questionId).param("owner", brandId).update() == 1;
    }

    /** «Показати всім»: on only with a visible brand answer; off always. */
    boolean setPublic(UUID brandId, UUID questionId, boolean value) {
        return jdbc.sql("""
                UPDATE product_questions q SET is_public = :value
                WHERE q.id = :id AND q.brand_id = :owner
                  AND (NOT :value OR EXISTS (SELECT 1 FROM question_messages m
                       WHERE m.question_id = q.id AND m.author_type = 'brand' AND m.hidden_at IS NULL))
                """)
            .param("id", questionId).param("owner", brandId).param("value", value).update() == 1;
    }

    void markRead(UUID buyerId, UUID questionId) {
        jdbc.sql("UPDATE product_questions SET buyer_unread = false WHERE id = :id AND buyer_id = :owner"
                + " AND buyer_unread")
            .param("id", questionId).param("owner", buyerId).update();
    }

    /* ---------- Rate limits ---------- */

    int questionsInLastHour(UUID buyerId) {
        return jdbc.sql("""
                SELECT count(*) FROM product_questions
                WHERE buyer_id = :buyer AND created_at > now() - interval '1 hour'
                """).param("buyer", buyerId).query(Integer.class).single();
    }

    /** The buyer's messages of the last hour that are not the first one of a thread. */
    int followUpsInLastHour(UUID buyerId) {
        return jdbc.sql("""
                SELECT count(*) FROM question_messages m JOIN product_questions q ON q.id = m.question_id
                WHERE q.buyer_id = :buyer AND m.author_type = 'buyer' AND m.created_at > now() - interval '1 hour'
                  AND m.id <> (SELECT f.id FROM question_messages f WHERE f.question_id = q.id
                               ORDER BY f.created_at, f.id LIMIT 1)
                """).param("buyer", buyerId).query(Integer.class).single();
    }

    /* ---------- Reads of threads ---------- */

    private static final String QUESTION_COLUMNS = """
        q.id, q.product_id, q.brand_id, q.buyer_id, q.topic, q.status, q.is_public, q.buyer_unread,
        q.waiting_since, q.created_at, q.updated_at, p.name AS product_name, p.price_uah,
        CASE WHEN p.photo_image_id IS NOT NULL THEN '/api/images/' || p.photo_image_id ELSE p.photo_url END
            AS product_photo,
        bp.name AS brand_name, b.display_name AS buyer_name
        """;

    private static final String QUESTION_FROM = """
        FROM product_questions q
        JOIN products p ON p.id = q.product_id
        JOIN brand_profiles bp ON bp.brand_id = q.brand_id
        JOIN buyer_accounts b ON b.id = q.buyer_id
        """;

    Optional<QuestionRow> find(Scope scope, UUID questionId) {
        return jdbc.sql("SELECT " + QUESTION_COLUMNS + QUESTION_FROM + " WHERE q.id = :id AND " + scope.sql("q"))
            .param("id", questionId).param("owner", scope.owner())
            .query((rs, n) -> question(rs)).optional();
    }

    /** Whether the thread exists at all (to tell 404 from 409 after a 0-row update). */
    Optional<Status> statusOf(Scope scope, UUID questionId) {
        return jdbc.sql("SELECT q.status FROM product_questions q WHERE q.id = :id AND " + scope.sql("q"))
            .param("id", questionId).param("owner", scope.owner())
            .query((rs, n) -> Status.fromDb(rs.getString("status"))).optional();
    }

    /** The messages of a thread in order; {@code reportedByReader}: the reader reported it already. */
    List<MessageRow> messages(UUID questionId, Scope reader) {
        return jdbc.sql("""
                SELECT m.id, m.author_type, m.text, m.hidden_at, m.created_at,
                       EXISTS (SELECT 1 FROM question_reports r WHERE r.message_id = m.id
                               AND r.reporter_type = :side AND r.reporter_id = :owner) AS reported
                FROM question_messages m
                WHERE m.question_id = :q
                ORDER BY m.created_at, m.id
                """)
            .param("q", questionId).param("side", reader.side().db()).param("owner", reader.owner())
            .query((rs, n) -> new MessageRow(rs.getObject("id", UUID.class), Author.fromDb(rs.getString("author_type")),
                rs.getString("text"), Timestamps.instant(rs, "hidden_at"), Timestamps.instant(rs, "created_at"),
                rs.getBoolean("reported")))
            .list();
    }

    /**
     * The list of one side: the buyer's threads newest first; the brand's of one status, the
     * overdue ones first (the longest wait first), then the newest.
     */
    List<SummaryRow> list(Scope scope, Status status, Instant overdueBefore) {
        String where = scope.sql("q") + (status == null ? "" : " AND q.status = :status");
        String order = scope.side() == Author.BUYER ? "q.updated_at DESC, q.id"
            : "(q.status = 'open' AND q.waiting_since < :overdue) DESC, "
                + "CASE WHEN q.status = 'open' THEN q.waiting_since END ASC NULLS LAST, q.updated_at DESC, q.id";
        var spec = jdbc.sql("SELECT " + QUESTION_COLUMNS + """
                , last.text AS last_text, last.author_type AS last_author, last.hidden_at AS last_hidden,
                  (SELECT count(*) FROM question_messages c WHERE c.question_id = q.id) AS messages_count
                """ + QUESTION_FROM + """
                JOIN LATERAL (SELECT m.text, m.author_type, m.hidden_at FROM question_messages m
                              WHERE m.question_id = q.id ORDER BY m.created_at DESC, m.id DESC LIMIT 1) last ON true
                WHERE """ + " " + where + " ORDER BY " + order + " LIMIT 200")
            .param("owner", scope.owner());
        if (status != null) {
            spec = spec.param("status", status.db());
        }
        if (scope.side() == Author.BRAND) {
            spec = spec.param("overdue", Timestamp.from(overdueBefore));
        }
        return spec.query((rs, n) -> new SummaryRow(question(rs), rs.getString("last_text"),
                Author.fromDb(rs.getString("last_author")), Timestamps.instant(rs, "last_hidden"),
                rs.getInt("messages_count")))
            .list();
    }

    int unreadCount(UUID buyerId) {
        return jdbc.sql("SELECT count(*) FROM product_questions WHERE buyer_id = :buyer AND buyer_unread")
            .param("buyer", buyerId).query(Integer.class).single();
    }

    record CountsRow(int open, int answered, int closed, int overdue) {}

    CountsRow brandCounts(UUID brandId, Instant overdueBefore) {
        return jdbc.sql("""
                SELECT count(*) FILTER (WHERE status = 'open') AS open,
                       count(*) FILTER (WHERE status = 'answered') AS answered,
                       count(*) FILTER (WHERE status = 'closed') AS closed,
                       count(*) FILTER (WHERE status = 'open' AND waiting_since < :overdue) AS overdue
                FROM product_questions WHERE brand_id = :brand
                """)
            .param("brand", brandId).param("overdue", Timestamp.from(overdueBefore))
            .query((rs, n) -> new CountsRow(rs.getInt("open"), rs.getInt("answered"), rs.getInt("closed"),
                rs.getInt("overdue")))
            .single();
    }

    Parties parties(UUID questionId) {
        return jdbc.sql("""
                SELECT ba.email AS brand_email, b.email AS buyer_email, bp.name AS brand_name, p.name AS product_name
                FROM product_questions q
                JOIN brand_accounts ba ON ba.id = q.brand_id
                JOIN brand_profiles bp ON bp.brand_id = q.brand_id
                JOIN buyer_accounts b ON b.id = q.buyer_id
                JOIN products p ON p.id = q.product_id
                WHERE q.id = :id
                """)
            .param("id", questionId)
            .query((rs, n) -> new Parties(rs.getString("brand_email"), rs.getString("buyer_email"),
                rs.getString("brand_name"), rs.getString("product_name")))
            .single();
    }

    /* ---------- The public Q&A ---------- */

    private static final String QA_FROM = """
        FROM product_questions q
        JOIN products p ON p.id = q.product_id AND p.status = 'published'
        JOIN buyer_accounts b ON b.id = q.buyer_id
        JOIN LATERAL (SELECT m.text, m.created_at, m.hidden_at FROM question_messages m
                      WHERE m.question_id = q.id AND m.author_type = 'buyer'
                      ORDER BY m.created_at, m.id LIMIT 1) fq ON true
        JOIN LATERAL (SELECT m.text, m.created_at, m.hidden_at FROM question_messages m
                      WHERE m.question_id = q.id AND m.author_type = 'brand'
                      ORDER BY m.created_at, m.id LIMIT 1) fa ON true
        WHERE q.product_id = :product AND q.is_public AND fq.hidden_at IS NULL AND fa.hidden_at IS NULL
        """;

    int publicCount(UUID productId) {
        return jdbc.sql("SELECT count(*) " + QA_FROM).param("product", productId).query(Integer.class).single();
    }

    List<QaItem> publicItems(UUID productId, int limit) {
        return jdbc.sql("""
                SELECT q.id, q.topic, b.display_name, fq.text AS question, fq.created_at AS asked_at,
                       fa.text AS answer, fa.created_at AS answered_at
                """ + QA_FROM + " ORDER BY fa.created_at DESC, q.id LIMIT :limit")
            .param("product", productId).param("limit", limit)
            .query((rs, n) -> new QaItem(rs.getObject("id", UUID.class), Topic.fromDb(rs.getString("topic")),
                rs.getString("question"), QuestionNames.shortName(rs.getString("display_name")),
                Timestamps.instant(rs, "asked_at"), rs.getString("answer"), Timestamps.instant(rs, "answered_at")))
            .list();
    }

    /* ---------- Reports ---------- */

    /** A message of a thread the reader may see, or empty (another account's → 404). */
    Optional<MessageOwner> messageFor(Scope scope, UUID messageId) {
        return jdbc.sql("""
                SELECT m.id, m.author_type, m.question_id FROM question_messages m
                JOIN product_questions q ON q.id = m.question_id
                WHERE m.id = :id AND """ + " " + scope.sql("q"))
            .param("id", messageId).param("owner", scope.owner())
            .query((rs, n) -> new MessageOwner(rs.getObject("id", UUID.class),
                Author.fromDb(rs.getString("author_type")), rs.getObject("question_id", UUID.class)))
            .optional();
    }

    /** One report per message and reporter: a repeated report changes nothing. */
    void insertReport(UUID messageId, Scope reporter, String reason) {
        jdbc.sql("""
                INSERT INTO question_reports (message_id, reporter_type, reporter_id, reason)
                VALUES (:message, :side, :owner, :reason)
                ON CONFLICT (message_id, reporter_type, reporter_id) DO NOTHING
                """)
            .param("message", messageId).param("side", reporter.side().db()).param("owner", reporter.owner())
            .param("reason", reason).update();
    }

    List<Report> reports(String status) {
        return jdbc.sql("""
                SELECT r.id, r.status, r.resolution, r.reporter_type, r.reason, r.created_at, r.resolved_at,
                       m.id AS message_id, m.author_type, m.text, m.hidden_at, m.created_at AS message_at,
                       q.id AS question_id, q.topic, p.id AS product_id, p.name AS product_name, bp.name AS brand_name,
                       (SELECT count(*) FROM question_reports o WHERE o.message_id = m.id) AS reports_count
                FROM question_reports r
                JOIN question_messages m ON m.id = r.message_id
                JOIN product_questions q ON q.id = m.question_id
                JOIN products p ON p.id = q.product_id
                JOIN brand_profiles bp ON bp.brand_id = q.brand_id
                WHERE (CAST(:status AS varchar) IS NULL OR r.status = :status)
                ORDER BY (r.status = 'open') DESC, r.created_at DESC, r.id
                LIMIT 200
                """)
            .param("status", status)
            .query((rs, n) -> new Report(rs.getObject("id", UUID.class), rs.getString("status").toUpperCase(Locale.ROOT),
                upper(rs.getString("resolution")), Author.fromDb(rs.getString("reporter_type")), rs.getString("reason"),
                Timestamps.instant(rs, "created_at"), Timestamps.instant(rs, "resolved_at"),
                new ReportedMessage(rs.getObject("message_id", UUID.class), Author.fromDb(rs.getString("author_type")),
                    rs.getString("text"), Timestamps.instant(rs, "hidden_at"), Timestamps.instant(rs, "message_at")),
                rs.getObject("question_id", UUID.class), Topic.fromDb(rs.getString("topic")),
                rs.getObject("product_id", UUID.class), rs.getString("product_name"), rs.getString("brand_name"),
                rs.getInt("reports_count")))
            .list();
    }

    Optional<UUID> reportMessage(UUID reportId) {
        return jdbc.sql("SELECT message_id FROM question_reports WHERE id = :id")
            .param("id", reportId).query(UUID.class).optional();
    }

    boolean dismiss(UUID adminId, UUID reportId) {
        return jdbc.sql("""
                UPDATE question_reports SET status = 'resolved', resolution = 'dismissed', resolved_by = :admin,
                       resolved_at = now()
                WHERE id = :id AND status = 'open'
                """)
            .param("id", reportId).param("admin", adminId).update() == 1;
    }

    /** Hides the message and resolves every open report of it; false when the report is not open. */
    boolean hide(UUID adminId, UUID reportId, UUID messageId) {
        int resolved = jdbc.sql("""
                UPDATE question_reports SET status = 'resolved', resolution = 'hidden', resolved_by = :admin,
                       resolved_at = now()
                WHERE message_id = :message AND status = 'open'
                  AND EXISTS (SELECT 1 FROM question_reports o WHERE o.id = :id AND o.status = 'open')
                """)
            .param("id", reportId).param("message", messageId).param("admin", adminId).update();
        if (resolved == 0) {
            return false;
        }
        jdbc.sql("UPDATE question_messages SET hidden_at = now() WHERE id = :message AND hidden_at IS NULL")
            .param("message", messageId).update();
        return true;
    }

    /* ---------- Mapping ---------- */

    private static QuestionRow question(ResultSet rs) throws SQLException {
        UUID productId = rs.getObject("product_id", UUID.class);
        return new QuestionRow(rs.getObject("id", UUID.class), productId, rs.getObject("brand_id", UUID.class),
            rs.getObject("buyer_id", UUID.class), Topic.fromDb(rs.getString("topic")),
            Status.fromDb(rs.getString("status")), rs.getBoolean("is_public"), rs.getBoolean("buyer_unread"),
            Timestamps.instant(rs, "waiting_since"), Timestamps.instant(rs, "created_at"),
            Timestamps.instant(rs, "updated_at"),
            new ProductRef(productId, rs.getString("product_name"), rs.getString("product_photo"),
                rs.getInt("price_uah"), rs.getString("brand_name")),
            rs.getString("buyer_name"));
    }

    private static String upper(String value) {
        return value == null ? null : value.toUpperCase(Locale.ROOT);
    }
}
