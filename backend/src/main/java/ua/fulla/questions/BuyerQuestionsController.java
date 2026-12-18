package ua.fulla.questions;

import java.util.List;
import java.util.UUID;
import org.springframework.http.HttpStatus;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;
import ua.fulla.common.SessionAccount;
import ua.fulla.questions.QuestionRepository.Scope;
import ua.fulla.questions.QuestionViews.CreateRequest;
import ua.fulla.questions.QuestionViews.MessageRequest;
import ua.fulla.questions.QuestionViews.ReportRequest;
import ua.fulla.questions.QuestionViews.Summary;
import ua.fulla.questions.QuestionViews.Thread;
import ua.fulla.questions.QuestionViews.UnreadCount;

/**
 * «Мої питання» (ADR-0035): {@code /api/questions/**}, ROLE_BUYER (SecurityConfig), CSRF on writes.
 * Only the buyer's own threads; anything else is 404.
 */
@RestController
class BuyerQuestionsController {

    private final QuestionService service;

    BuyerQuestionsController(QuestionService service) {
        this.service = service;
    }

    @PostMapping("/api/questions")
    @ResponseStatus(HttpStatus.CREATED)
    Thread ask(@AuthenticationPrincipal SessionAccount buyer, @RequestBody(required = false) CreateRequest body) {
        return service.ask(buyer.accountId(), body);
    }

    @GetMapping("/api/questions")
    List<Summary> list(@AuthenticationPrincipal SessionAccount buyer) {
        return service.buyerList(buyer.accountId());
    }

    /** The badge of «Мої питання»: threads with a brand answer not opened yet. */
    @GetMapping("/api/questions/unread-count")
    UnreadCount unread(@AuthenticationPrincipal SessionAccount buyer) {
        return service.unreadCount(buyer.accountId());
    }

    @GetMapping("/api/questions/{id}")
    Thread thread(@AuthenticationPrincipal SessionAccount buyer, @PathVariable UUID id) {
        return service.buyerThread(buyer.accountId(), id);
    }

    @PostMapping("/api/questions/{id}/messages")
    Thread write(@AuthenticationPrincipal SessionAccount buyer, @PathVariable UUID id,
            @RequestBody(required = false) MessageRequest body) {
        return service.buyerWrite(buyer.accountId(), id, body == null ? null : body.text());
    }

    @PostMapping("/api/questions/messages/{messageId}/report")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    void report(@AuthenticationPrincipal SessionAccount buyer, @PathVariable UUID messageId,
            @RequestBody(required = false) ReportRequest body) {
        service.report(Scope.buyer(buyer.accountId()), messageId, body == null ? null : body.reason());
    }
}
