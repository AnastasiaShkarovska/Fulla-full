package ua.fulla.questions;

import java.util.UUID;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.stereotype.Component;

/**
 * DEMO "mail" of questions (ADR-0035), like the orders' demo mail (ADR-0029): every letter goes to
 * the backend log, marked [DEMO MAIL]; nothing leaves the machine. Never the message text: only
 * the product's name and the link to the thread.
 */
@Component
class QuestionNotifier {

    private static final Logger log = LoggerFactory.getLogger(QuestionNotifier.class);

    void newQuestion(String brandEmail, String productName, UUID questionId) {
        log.info("[DEMO MAIL] To: {}\nSubject: FULLA: нове питання про «{}»\n  Відповісти: /brand/questions?id={}",
            brandEmail, productName, questionId);
    }

    void answered(String buyerEmail, String brandName, String productName, UUID questionId) {
        if (buyerEmail == null) {
            return; // a buyer with a phone only: the badge of «Мої питання» is enough
        }
        log.info("[DEMO MAIL] To: {}\nSubject: FULLA: {} відповів на ваше питання про «{}»\n  Читати: /questions/{}",
            buyerEmail, brandName, productName, questionId);
    }
}
