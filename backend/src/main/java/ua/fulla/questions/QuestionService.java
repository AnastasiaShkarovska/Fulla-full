package ua.fulla.questions;

import java.time.Duration;
import java.time.Instant;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.boot.context.properties.EnableConfigurationProperties;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.transaction.support.TransactionSynchronization;
import org.springframework.transaction.support.TransactionSynchronizationManager;
import ua.fulla.common.ApiException;
import ua.fulla.common.ErrorCode;
import ua.fulla.questions.QuestionRepository.MessageRow;
import ua.fulla.questions.QuestionRepository.QuestionRow;
import ua.fulla.questions.QuestionRepository.Scope;
import ua.fulla.questions.QuestionRepository.SummaryRow;
import ua.fulla.questions.QuestionValues.Author;
import ua.fulla.questions.QuestionValues.BrandFilter;
import ua.fulla.questions.QuestionValues.ReportAction;
import ua.fulla.questions.QuestionValues.ReportStatus;
import ua.fulla.questions.QuestionValues.Status;
import ua.fulla.questions.QuestionValues.Topic;
import ua.fulla.questions.QuestionViews.BrandCounts;
import ua.fulla.questions.QuestionViews.CreateRequest;
import ua.fulla.questions.QuestionViews.Message;
import ua.fulla.questions.QuestionViews.QaPage;
import ua.fulla.questions.QuestionViews.Report;
import ua.fulla.questions.QuestionViews.Summary;
import ua.fulla.questions.QuestionViews.Thread;
import ua.fulla.questions.QuestionViews.UnreadCount;

/**
 * «Запитати бренд» (ADR-0035): the buyer asks about a product and writes again, the product's
 * brand answers, closes and chooses what everyone sees, both report the other side's messages and
 * the administrator decides. Another account's thread or message is always 404.
 */
@Service
@EnableConfigurationProperties(QuestionProperties.class)
class QuestionService {

    static final int MAX_TEXT = 1000;
    static final int MAX_REASON = 500;
    static final int PREVIEW = 140;
    static final int PUBLIC_LIMIT = 50;

    private static final Logger log = LoggerFactory.getLogger(QuestionService.class);

    private final QuestionRepository repository;
    private final QuestionNotifier notifier;
    private final QuestionProperties properties;

    QuestionService(QuestionRepository repository, QuestionNotifier notifier, QuestionProperties properties) {
        this.repository = repository;
        this.notifier = notifier;
        this.properties = properties;
    }

    /* ---------- Everyone ---------- */

    QaPage publicQa(UUID productId) {
        return new QaPage(repository.publicCount(productId), repository.publicItems(productId, PUBLIC_LIMIT));
    }

    /* ---------- The buyer ---------- */

    /** A new thread: checks in form order (product, topic, text), then the hourly limit. */
    @Transactional
    Thread ask(UUID buyerId, CreateRequest request) {
        if (request == null || request.productId() == null) {
            throw invalid("productId", "productId: required");
        }
        UUID brandId = repository.brandOfPublished(request.productId())
            .orElseThrow(() -> notFound("No such published product"));
        Topic topic = Topic.parse(request.topic())
            .orElseThrow(() -> invalid("topic", "topic: SIZE, MATERIAL, STOCK, DELIVERY or OTHER"));
        String text = text(request.text());
        if (repository.questionsInLastHour(buyerId) >= properties.maxQuestionsPerHour()) {
            throw tooMany("At most " + properties.maxQuestionsPerHour() + " questions an hour");
        }
        UUID id = repository.insertQuestion(request.productId(), brandId, buyerId, topic);
        repository.insertMessage(id, Author.BUYER, text);
        var parties = repository.parties(id);
        afterCommit(() -> notifier.newQuestion(parties.brandEmail(), parties.productName(), id));
        return thread(Scope.buyer(buyerId), id);
    }

    List<Summary> buyerList(UUID buyerId) {
        return summaries(Scope.buyer(buyerId), null);
    }

    UnreadCount unreadCount(UUID buyerId) {
        return new UnreadCount(repository.unreadCount(buyerId));
    }

    /** The thread; opening it reads the brand's new answer (the badge goes down). */
    @Transactional
    Thread buyerThread(UUID buyerId, UUID questionId) {
        Thread thread = thread(Scope.buyer(buyerId), questionId);
        repository.markRead(buyerId, questionId);
        return thread;
    }

    @Transactional
    Thread buyerWrite(UUID buyerId, UUID questionId, String rawText) {
        Scope scope = Scope.buyer(buyerId);
        String text = text(rawText);
        if (repository.followUpsInLastHour(buyerId) >= properties.maxMessagesPerHour()) {
            throw tooMany("At most " + properties.maxMessagesPerHour() + " messages an hour");
        }
        if (!repository.buyerFollowUp(buyerId, questionId)) {
            throw refused(scope, questionId);
        }
        repository.insertMessage(questionId, Author.BUYER, text);
        return thread(scope, questionId);
    }

    /* ---------- The brand (only threads about its own products) ---------- */

    List<Summary> brandList(UUID brandId, String filter) {
        BrandFilter value = QuestionValues.parse(BrandFilter.class, filter == null ? "NEW" : filter)
            .orElseThrow(() -> invalid("filter", "filter: NEW, ANSWERED or CLOSED"));
        return summaries(Scope.brand(brandId), value.status());
    }

    BrandCounts brandCounts(UUID brandId) {
        var row = repository.brandCounts(brandId, overdueBefore());
        return new BrandCounts(row.open(), row.answered(), row.closed(), row.overdue());
    }

    Thread brandThread(UUID brandId, UUID questionId) {
        return thread(Scope.brand(brandId), questionId);
    }

    @Transactional
    Thread brandAnswer(UUID brandId, UUID questionId, String rawText) {
        Scope scope = Scope.brand(brandId);
        String text = text(rawText);
        if (!repository.brandAnswer(brandId, questionId)) {
            throw refused(scope, questionId);
        }
        repository.insertMessage(questionId, Author.BRAND, text);
        var parties = repository.parties(questionId);
        afterCommit(() -> notifier.answered(parties.buyerEmail(), parties.brandName(), parties.productName(),
            questionId));
        return thread(scope, questionId);
    }

    @Transactional
    Thread close(UUID brandId, UUID questionId) {
        Scope scope = Scope.brand(brandId);
        if (!repository.close(brandId, questionId)) {
            throw refused(scope, questionId);
        }
        return thread(scope, questionId);
    }

    /** «Показати всім на сторінці товару»: on only once the brand has answered (409 before). */
    @Transactional
    Thread setPublic(UUID brandId, UUID questionId, Boolean value) {
        if (value == null) {
            throw invalid("isPublic", "isPublic: true or false");
        }
        Scope scope = Scope.brand(brandId);
        if (!repository.setPublic(brandId, questionId, value)) {
            repository.statusOf(scope, questionId).orElseThrow(() -> notFound("No such question"));
            throw new ApiException(HttpStatus.CONFLICT, ErrorCode.INVALID_STATE,
                "Only a question with a brand answer can be shown to everyone");
        }
        return thread(scope, questionId);
    }

    /* ---------- Reports (both sides) ---------- */

    /** «Поскаржитися» on a message of the other side in one's own thread. */
    @Transactional
    void report(Scope reporter, UUID messageId, String rawReason) {
        var message = repository.messageFor(reporter, messageId).orElseThrow(() -> notFound("No such message"));
        if (message.author() == reporter.side()) {
            throw invalid("messageId", "messageId: one's own message can't be reported");
        }
        String reason = rawReason == null || rawReason.isBlank() ? null : clean(rawReason);
        if (reason != null && reason.length() > MAX_REASON) {
            throw invalid("reason", "reason: at most 500 characters");
        }
        repository.insertReport(messageId, reporter, reason);
        log.info("Question message {} reported by a {}", messageId, reporter.side());
    }

    /* ---------- The administrator ---------- */

    List<Report> reports(String status) {
        String value = null;
        if (status != null && !status.isBlank()) {
            value = QuestionValues.parse(ReportStatus.class, status)
                .orElseThrow(() -> invalid("status", "status: OPEN or RESOLVED")).db();
        }
        return repository.reports(value);
    }

    @Transactional
    void resolve(UUID adminId, UUID reportId, String rawAction) {
        ReportAction action = QuestionValues.parse(ReportAction.class, rawAction)
            .orElseThrow(() -> invalid("action", "action: DISMISS or HIDE"));
        UUID messageId = repository.reportMessage(reportId).orElseThrow(() -> notFound("No such report"));
        boolean done = action == ReportAction.HIDE ? repository.hide(adminId, reportId, messageId)
            : repository.dismiss(adminId, reportId);
        if (!done) {
            throw new ApiException(HttpStatus.CONFLICT, ErrorCode.INVALID_STATE, "The report is already resolved");
        }
    }

    /* ---------- Helpers ---------- */

    private Thread thread(Scope scope, UUID questionId) {
        QuestionRow row = repository.find(scope, questionId).orElseThrow(() -> notFound("No such question"));
        List<Message> messages = repository.messages(questionId, scope).stream()
            .map(message -> message(message, scope.side()))
            .toList();
        return new Thread(row.id(), row.product(), row.topic(), row.status(), row.isPublic(),
            QuestionNames.shortName(row.buyerName()), overdue(row), row.status() != Status.CLOSED, messages,
            row.createdAt(), row.updatedAt());
    }

    private List<Summary> summaries(Scope scope, Status status) {
        Instant before = overdueBefore();
        return repository.list(scope, status, before).stream().map(summary -> summary(summary, scope.side()))
            .toList();
    }

    private Summary summary(SummaryRow row, Author reader) {
        QuestionRow q = row.question();
        String last = row.lastHiddenAt() != null ? null : preview(row.lastText());
        boolean unread = reader == Author.BUYER ? q.buyerUnread() : q.status() == Status.OPEN;
        return new Summary(q.id(), q.product(), q.topic(), q.status(), q.isPublic(),
            QuestionNames.shortName(q.buyerName()), last, row.lastAuthor(), unread, overdue(q), row.messagesCount(),
            q.createdAt(), q.updatedAt());
    }

    private static Message message(MessageRow row, Author reader) {
        boolean hidden = row.hiddenAt() != null;
        return new Message(row.id(), row.author(), hidden ? null : row.text(), hidden, row.author() == reader,
            row.reportedByReader(), row.createdAt());
    }

    private boolean overdue(QuestionRow row) {
        return row.status() == Status.OPEN && row.waitingSince() != null
            && row.waitingSince().isBefore(overdueBefore());
    }

    private Instant overdueBefore() {
        return Instant.now().minus(Duration.ofHours(properties.answerHours()));
    }

    /** After a 0-row update: 404 for another account's or an unknown thread, else 409. */
    private ApiException refused(Scope scope, UUID questionId) {
        repository.statusOf(scope, questionId).orElseThrow(() -> notFound("No such question"));
        return new ApiException(HttpStatus.CONFLICT, ErrorCode.INVALID_STATE, "The question is closed");
    }

    /** The text of a message: trimmed, without control characters but line breaks and tabs, 1–1000. */
    static String text(String raw) {
        String text = raw == null ? "" : clean(raw);
        if (text.isEmpty() || text.length() > MAX_TEXT) {
            throw invalid("text", "text: 1-1000 characters");
        }
        return text;
    }

    private static String clean(String raw) {
        return raw.replaceAll("[\\p{Cc}&&[^\\n\\t]]", "").replace("\r", "").strip();
    }

    private static String preview(String text) {
        if (text == null || text.length() <= PREVIEW) {
            return text;
        }
        return text.substring(0, PREVIEW - 1).stripTrailing() + "…";
    }

    private static ApiException invalid(String field, String message) {
        return new ApiException(HttpStatus.BAD_REQUEST, ErrorCode.VALIDATION_FAILED, message,
            Map.of(field, ErrorCode.VALIDATION_FAILED));
    }

    private static ApiException notFound(String message) {
        return new ApiException(HttpStatus.NOT_FOUND, ErrorCode.NOT_FOUND, message);
    }

    private static ApiException tooMany(String message) {
        return new ApiException(HttpStatus.TOO_MANY_REQUESTS, ErrorCode.TOO_MANY_REQUESTS, message);
    }

    /** The demo mail goes only once the change is committed, and never breaks the request. */
    private static void afterCommit(Runnable action) {
        Runnable safe = () -> {
            try {
                action.run();
            } catch (RuntimeException e) {
                log.warn("Question notification failed", e);
            }
        };
        if (TransactionSynchronizationManager.isSynchronizationActive()) {
            TransactionSynchronizationManager.registerSynchronization(new TransactionSynchronization() {
                @Override
                public void afterCommit() {
                    safe.run();
                }
            });
        } else {
            safe.run();
        }
    }
}
