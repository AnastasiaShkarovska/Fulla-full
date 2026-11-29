package ua.fulla.buyer;

import java.sql.ResultSet;
import java.sql.SQLException;
import java.util.Optional;
import java.util.UUID;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Repository;
import ua.fulla.common.Timestamps;

/**
 * SQL for {@code buyer_accounts} (data-model.md §2.5). A separate table from brand accounts, so
 * one email may be a brand and a buyer (ADR-0012). The email must already be normalized (T-10).
 */
@Repository
class BuyerAccountRepository {

    private final JdbcClient jdbc;

    BuyerAccountRepository(JdbcClient jdbc) {
        this.jdbc = jdbc;
    }

    /**
     * Inserts the account and returns its ID: exactly one of email / phone is given (already
     * normalized), the name may be null. A taken email or phone fails on its UNIQUE index with
     * DuplicateKeyException; there is no check before the insert (NFR-04).
     */
    UUID insert(String email, String phone, String passwordHash, String displayName) {
        return jdbc.sql("""
                INSERT INTO buyer_accounts (email, phone, password_hash, display_name)
                VALUES (:email, :phone, :passwordHash, :displayName)
                RETURNING id
                """)
            .param("email", email)
            .param("phone", phone)
            .param("passwordHash", passwordHash)
            .param("displayName", displayName)
            .query(UUID.class)
            .single();
    }

    private static final String SELECT = """
        SELECT id, email, phone, password_hash, display_name, created_at FROM buyer_accounts
        """;

    /** The account of a normalized email (T-10). */
    Optional<BuyerAccount> findByEmail(String email) {
        return jdbc.sql(SELECT + "WHERE email = :email").param("email", email)
            .query(BuyerAccountRepository::mapRow).optional();
    }

    /** The account of a phone in E.164 (ADR-0016). */
    Optional<BuyerAccount> findByPhone(String phone) {
        return jdbc.sql(SELECT + "WHERE phone = :phone").param("phone", phone)
            .query(BuyerAccountRepository::mapRow).optional();
    }

    Optional<BuyerAccount> findById(UUID id) {
        return jdbc.sql(SELECT + "WHERE id = :id").param("id", id)
            .query(BuyerAccountRepository::mapRow).optional();
    }

    private static BuyerAccount mapRow(ResultSet rs, int rowNum) throws SQLException {
        return new BuyerAccount(
            rs.getObject("id", UUID.class),
            rs.getString("email"),
            rs.getString("phone"),
            rs.getString("password_hash"),
            rs.getString("display_name"),
            Timestamps.instant(rs, "created_at"));
    }
}
