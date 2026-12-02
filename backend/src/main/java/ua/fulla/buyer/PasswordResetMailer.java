package ua.fulla.buyer;

/**
 * Sends a buyer the link of a password reset (ADR-0026). The project has no mail service yet: the
 * only implementation, {@link LogPasswordResetMailer}, writes the link to the backend log for the
 * local demo. Real sending (SMTP) is a second implementation, described in ADR-0026.
 */
interface PasswordResetMailer {

    /** Sends {@code link} (…/reset-password?token=…) to {@code email}; must not throw for a bad address. */
    void sendResetLink(String email, String link);
}
