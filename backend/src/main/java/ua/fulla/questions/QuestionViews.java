package ua.fulla.questions;

import java.time.Instant;
import java.util.List;
import java.util.UUID;
import ua.fulla.questions.QuestionValues.Author;
import ua.fulla.questions.QuestionValues.Status;
import ua.fulla.questions.QuestionValues.Topic;

/** Request and response records of questions (ADR-0035, docs/architecture/api.md §2.7). */
final class QuestionViews {

    private QuestionViews() {}

    /* ---------- Requests ---------- */

    /** POST /api/questions. */
    record CreateRequest(UUID productId, String topic, String text) {}

    /** POST …/{id}/messages. */
    record MessageRequest(String text) {}

    /** POST …/messages/{messageId}/report. */
    record ReportRequest(String reason) {}

    /** PUT /api/cabinet/questions/{id}/public. */
    record PublicRequest(Boolean isPublic) {}

    /** POST /api/admin/question-reports/{id}/resolve. */
    record ResolveRequest(String action) {}

    /* ---------- Responses ---------- */

    /** The product a thread is about: enough for the mini card. */
    record ProductRef(UUID id, String name, String photoUrl, int priceUah, String brandName) {}

    /**
     * One message. {@code text} is null when the administrator hid it ({@code hidden}); {@code mine}:
     * written by the side that reads it.
     */
    record Message(UUID id, Author author, String text, boolean hidden, boolean mine, boolean reportedByMe,
            Instant createdAt) {}

    /**
     * A row of «Мої питання» or of the cabinet. {@code unread}: the buyer has a brand answer not
     * opened yet (buyer) or the thread waits for the brand (brand). {@code overdue}: OPEN for
     * longer than {@code fulla.questions.answer-hours}.
     */
    record Summary(UUID id, ProductRef product, Topic topic, Status status, boolean isPublic, String askedBy,
            String lastMessage, Author lastAuthor, boolean unread, boolean overdue, int messagesCount,
            Instant createdAt, Instant updatedAt) {}

    /** A whole thread. */
    record Thread(UUID id, ProductRef product, Topic topic, Status status, boolean isPublic, String askedBy,
            boolean overdue, boolean canReply, List<Message> messages, Instant createdAt, Instant updatedAt) {}

    /** GET /api/questions/unread-count. */
    record UnreadCount(int count) {}

    /** GET /api/cabinet/questions/counts: the cabinet's tabs and the menu badge ({@code open}). */
    record BrandCounts(int open, int answered, int closed, int overdue) {}

    /** The public Q&A of a product. */
    record QaItem(UUID id, Topic topic, String question, String askedBy, Instant askedAt, String answer,
            Instant answeredAt) {}

    record QaPage(int count, List<QaItem> items) {}

    /* ---------- The administrator ---------- */

    record ReportedMessage(UUID id, Author author, String text, Instant hiddenAt, Instant createdAt) {}

    /** A report in «Скарги на питання». {@code reportsCount}: all reports of the same message. */
    record Report(UUID id, String status, String resolution, Author reporterType, String reason,
            Instant createdAt, Instant resolvedAt, ReportedMessage message, UUID questionId, Topic topic,
            UUID productId, String productName, String brandName, int reportsCount) {}
}
