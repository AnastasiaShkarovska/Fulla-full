package ua.fulla.questions;

import java.util.List;
import java.util.UUID;
import org.springframework.http.HttpStatus;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;
import ua.fulla.common.SessionAccount;
import ua.fulla.questions.QuestionRepository.Scope;
import ua.fulla.questions.QuestionViews.BrandCounts;
import ua.fulla.questions.QuestionViews.MessageRequest;
import ua.fulla.questions.QuestionViews.PublicRequest;
import ua.fulla.questions.QuestionViews.ReportRequest;
import ua.fulla.questions.QuestionViews.Summary;
import ua.fulla.questions.QuestionViews.Thread;

/**
 * «Питання» of the brand cabinet (ADR-0035): {@code /api/cabinet/questions/**}, ROLE_BRAND. Only
 * threads about the session brand's own products; another brand's → 404.
 */
@RestController
class BrandQuestionsController {

    private final QuestionService service;

    BrandQuestionsController(QuestionService service) {
        this.service = service;
    }

    /** {@code filter}: NEW (default), ANSWERED, CLOSED. */
    @GetMapping("/api/cabinet/questions")
    List<Summary> list(@AuthenticationPrincipal SessionAccount brand,
            @RequestParam(required = false) String filter) {
        return service.brandList(brand.accountId(), filter);
    }

    @GetMapping("/api/cabinet/questions/counts")
    BrandCounts counts(@AuthenticationPrincipal SessionAccount brand) {
        return service.brandCounts(brand.accountId());
    }

    @GetMapping("/api/cabinet/questions/{id}")
    Thread thread(@AuthenticationPrincipal SessionAccount brand, @PathVariable UUID id) {
        return service.brandThread(brand.accountId(), id);
    }

    @PostMapping("/api/cabinet/questions/{id}/messages")
    Thread answer(@AuthenticationPrincipal SessionAccount brand, @PathVariable UUID id,
            @RequestBody(required = false) MessageRequest body) {
        return service.brandAnswer(brand.accountId(), id, body == null ? null : body.text());
    }

    @PostMapping("/api/cabinet/questions/{id}/close")
    Thread close(@AuthenticationPrincipal SessionAccount brand, @PathVariable UUID id) {
        return service.close(brand.accountId(), id);
    }

    @PutMapping("/api/cabinet/questions/{id}/public")
    Thread setPublic(@AuthenticationPrincipal SessionAccount brand, @PathVariable UUID id,
            @RequestBody(required = false) PublicRequest body) {
        return service.setPublic(brand.accountId(), id, body == null ? null : body.isPublic());
    }

    @PostMapping("/api/cabinet/questions/messages/{messageId}/report")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    void report(@AuthenticationPrincipal SessionAccount brand, @PathVariable UUID messageId,
            @RequestBody(required = false) ReportRequest body) {
        service.report(Scope.brand(brand.accountId()), messageId, body == null ? null : body.reason());
    }
}
