package ua.fulla.questions;

import java.util.List;
import java.util.UUID;
import org.springframework.http.HttpStatus;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;
import ua.fulla.common.SessionAccount;
import ua.fulla.questions.QuestionViews.Report;
import ua.fulla.questions.QuestionViews.ResolveRequest;

/** «Скарги на питання» of the administrator (ADR-0035): ROLE_ADMIN on {@code /api/admin/**}. */
@RestController
class AdminQuestionReportsController {

    private final QuestionService service;

    AdminQuestionReportsController(QuestionService service) {
        this.service = service;
    }

    /** {@code status}: OPEN, RESOLVED or nothing (all, the open ones first). */
    @GetMapping("/api/admin/question-reports")
    List<Report> list(@RequestParam(required = false) String status) {
        return service.reports(status);
    }

    /** {@code action}: DISMISS (nothing changes) or HIDE (the message is hidden for everyone). */
    @PostMapping("/api/admin/question-reports/{id}/resolve")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    void resolve(@AuthenticationPrincipal SessionAccount admin, @PathVariable UUID id,
            @RequestBody(required = false) ResolveRequest body) {
        service.resolve(admin.accountId(), id, body == null ? null : body.action());
    }
}
