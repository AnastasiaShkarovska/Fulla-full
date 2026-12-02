package ua.fulla.buyer;

import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.security.SecureRandom;
import java.time.Duration;
import java.util.Base64;
import java.util.HexFormat;
import java.util.UUID;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.HttpStatus;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import ua.fulla.common.AccountSessions;
import ua.fulla.common.ApiException;
import ua.fulla.common.ErrorCode;
import ua.fulla.common.SessionAccount;
import ua.fulla.common.StrictEmailValidator;

/**
 * «Забули пароль?» of a buyer (api.md §2.3, ADR-0026): a one-time link by email, valid for
 * {@code fulla.password-reset.token-ttl} (30 minutes). The answer never says whether the email
 * has an account. Brands keep the stub page: this is buyers only.
 */
@Service
class PasswordResetService {

    /** 32 random bytes = 256 bits: the link can't be guessed. */
    private static final int TOKEN_BYTES = 32;

    private final BuyerAccountRepository accounts;
    private final PasswordResetTokenRepository tokens;
    private final PasswordResetMailer mailer;
    private final PasswordEncoder passwordEncoder;
    private final AccountSessions accountSessions;
    private final Duration ttl;
    private final String linkBase;
    private final SecureRandom random = new SecureRandom();

    PasswordResetService(BuyerAccountRepository accounts, PasswordResetTokenRepository tokens,
            PasswordResetMailer mailer, PasswordEncoder passwordEncoder, AccountSessions accountSessions,
            @Value("${fulla.password-reset.token-ttl}") Duration ttl,
            @Value("${fulla.password-reset.link-base}") String linkBase) {
        this.accounts = accounts;
        this.tokens = tokens;
        this.mailer = mailer;
        this.passwordEncoder = passwordEncoder;
        this.accountSessions = accountSessions;
        this.ttl = ttl;
        this.linkBase = linkBase.endsWith("/") ? linkBase.substring(0, linkBase.length() - 1) : linkBase;
    }

    /**
     * Sends a new link if the (already format-checked) email belongs to a buyer; otherwise does
     * nothing. The open links of that buyer end, so only the newest one works.
     */
    @Transactional
    void requestReset(String rawEmail) {
        String email = StrictEmailValidator.normalize(rawEmail);
        accounts.findByEmail(email).ifPresent(buyer -> {
            String token = newToken();
            tokens.endOpen(buyer.id());
            tokens.insert(buyer.id(), hash(token), ttl);
            mailer.sendResetLink(email, linkBase + "/reset-password?token=" + token);
        });
    }

    /**
     * Sets the new password (format checked on the request) if the token is valid, and ends every
     * session of the buyer: whoever had the old password is logged out. Unknown, expired or used
     * token → {@code 400 RESET_TOKEN_INVALID}.
     */
    @Transactional
    void confirmReset(String token, String newPassword) {
        UUID buyerId = tokens.use(hash(token.strip()))
            .orElseThrow(() -> new ApiException(HttpStatus.BAD_REQUEST, ErrorCode.RESET_TOKEN_INVALID,
                "The reset link is unknown, expired or already used"));
        accounts.updatePasswordHash(buyerId, passwordEncoder.encode(newPassword));
        tokens.endOpen(buyerId);
        accountSessions.endOthers(SessionAccount.AccountType.BUYER, buyerId, null);
    }

    private String newToken() {
        byte[] bytes = new byte[TOKEN_BYTES];
        random.nextBytes(bytes);
        return Base64.getUrlEncoder().withoutPadding().encodeToString(bytes);
    }

    /** SHA-256 of the token as 64 lower-case hex characters (the stored form). */
    static String hash(String token) {
        try {
            byte[] digest = MessageDigest.getInstance("SHA-256").digest(token.getBytes(StandardCharsets.UTF_8));
            return HexFormat.of().formatHex(digest);
        } catch (NoSuchAlgorithmException e) {
            throw new IllegalStateException("SHA-256 is part of every JDK", e);
        }
    }
}
