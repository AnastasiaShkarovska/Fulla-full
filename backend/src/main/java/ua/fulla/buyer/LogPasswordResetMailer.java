package ua.fulla.buyer;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.stereotype.Component;

/**
 * Dev/demo "mail" of the password reset (ADR-0026): the link goes to the backend log, marked
 * [DEMO], so it can be opened by hand on the laptop demo. Nothing leaves the machine. Never use it
 * where real buyers reset passwords: the log then holds working links (ADR-0026, Consequences).
 */
@Component
class LogPasswordResetMailer implements PasswordResetMailer {

    private static final Logger log = LoggerFactory.getLogger(LogPasswordResetMailer.class);

    @Override
    public void sendResetLink(String email, String link) {
        log.info("[DEMO] Password reset link for {} (no real email is sent): {}", email, link);
    }
}
