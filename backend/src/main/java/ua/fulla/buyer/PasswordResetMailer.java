package ua.fulla.buyer;

/**
 * Sends a buyer the code of a password reset. The project has no mail service yet: the only
 * implementation, {@link DemoPasswordResetMailer}, writes the code to the backend log. Real mail
 * (SMTP) is a second implementation; nothing else has to change for it.
 */
interface PasswordResetMailer {

    /** Sends the 6-digit {@code code} to {@code email}; must not throw for a bad address. */
    void sendResetCode(String email, String code);
}
