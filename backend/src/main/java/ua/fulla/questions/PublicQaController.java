package ua.fulla.questions;

import java.util.UUID;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.RestController;
import ua.fulla.questions.QuestionViews.QaPage;

/**
 * «Питання і відповіді» of a product (ADR-0035): public. Only threads the brand showed to everyone,
 * only the first question and the first answer, the buyer as «Олена К.» or null («Покупець»).
 */
@RestController
class PublicQaController {

    private final QuestionService service;

    PublicQaController(QuestionService service) {
        this.service = service;
    }

    @GetMapping("/api/products/{id}/qa")
    QaPage qa(@PathVariable UUID id) {
        return service.publicQa(id);
    }
}
