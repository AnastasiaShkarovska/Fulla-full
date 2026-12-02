package ua.fulla.buyer;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.stereotype.Component;

/**
 * DEMO "mail" of the password reset: the code goes to the backend log, marked [DEMO]. Nothing
 * leaves the machine. Never use it where real buyers reset passwords: the log then holds working
 * codes.
 */
@Component
class DemoPasswordResetMailer implements PasswordResetMailer {

    private static final Logger log = LoggerFactory.getLogger(DemoPasswordResetMailer.class);

    @Override
    public void sendResetCode(String email, String code) {
        log.info("[DEMO] Password reset code for {} (no real email is sent): {}", email, code);
    }
}
