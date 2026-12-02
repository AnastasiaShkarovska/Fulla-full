package ua.fulla.buyer;

import java.time.Instant;
import java.time.LocalDate;
import java.util.UUID;

/**
 * A row of {@code buyer_accounts} (data-model.md §2.5): at least one of email / phone is set;
 * {@code birthDate} is optional (ADR-0027).
 */
record BuyerAccount(UUID id, String email, String phone, String passwordHash, String displayName,
        LocalDate birthDate, Instant createdAt) {

    /** The login the buyer uses: the email or the phone. */
    String login() {
        return email != null ? email : phone;
    }

    @Override
    public String toString() {
        return "BuyerAccount[id=" + id + ", email=" + email + ", phone=" + phone + ", passwordHash=***]";
    }
}
