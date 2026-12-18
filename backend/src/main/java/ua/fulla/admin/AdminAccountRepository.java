package ua.fulla.admin;

import java.util.Optional;
import java.util.UUID;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Repository;

/** SQL of {@code admin_accounts} (ADR-0034). */
@Repository
class AdminAccountRepository {

    record AdminAccount(UUID id, String email, String passwordHash) {

        // Never print the hash, e.g. if the record ends up in a log line.
        @Override
        public String toString() {
            return "AdminAccount[id=" + id + ", email=" + email + ", passwordHash=***]";
        }
    }

    private final JdbcClient jdbc;

    AdminAccountRepository(JdbcClient jdbc) {
        this.jdbc = jdbc;
    }

    Optional<AdminAccount> findByEmail(String normalizedEmail) {
        return jdbc.sql("SELECT id, email, password_hash FROM admin_accounts WHERE email = :email")
            .param("email", normalizedEmail)
            .query((rs, n) -> new AdminAccount(rs.getObject("id", UUID.class), rs.getString("email"),
                rs.getString("password_hash")))
            .optional();
    }

    /** A new account, or a new password for an existing one; returns the account's ID. */
    UUID upsert(String normalizedEmail, String passwordHash) {
        return jdbc.sql("""
                INSERT INTO admin_accounts (email, password_hash) VALUES (:email, :hash)
                ON CONFLICT (email) DO UPDATE SET password_hash = EXCLUDED.password_hash
                RETURNING id
                """)
            .param("email", normalizedEmail).param("hash", passwordHash)
            .query(UUID.class).single();
    }
}
