package ua.fulla.buyer;

import java.time.Instant;
import java.util.UUID;

/** A row of {@code buyer_accounts} (data-model.md §2.5): exactly one of email / phone is set. */
record BuyerAccount(UUID id, String email, String phone, String passwordHash, String displayName,
        Instant createdAt) {

    /** The login the buyer uses: the email or the phone. */
    String login() {
        return email != null ? email : phone;
    }

    @Override
    public String toString() {
        return "BuyerAccount[id=" + id + ", email=" + email + ", phone=" + phone + ", passwordHash=***]";
    }
}
