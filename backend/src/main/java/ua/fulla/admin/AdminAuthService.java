package ua.fulla.admin;

import java.util.Locale;
import java.util.UUID;
import java.util.regex.Pattern;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.http.HttpStatus;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import ua.fulla.common.ApiException;
import ua.fulla.common.ErrorCode;
import ua.fulla.common.PasswordLengthValidator;

/**
 * Administrator login (ADR-0034). Unlike brands and buyers (ADR-0018), a wrong email and a wrong
 * password answer the same 401 INVALID_CREDENTIALS: nobody outside should learn an admin email.
 */
@Service
class AdminAuthService {

    private static final Logger log = LoggerFactory.getLogger(AdminAuthService.class);
    private static final Pattern EMAIL = Pattern.compile("[^@\\s]+@[^@\\s]+\\.[^@\\s]+");
    /** Longer than the 8 characters of brands and buyers: one admin account sees every request. */
    static final int MIN_PASSWORD = 12;

    record AuthenticatedAdmin(UUID id, String email) {}

    private final AdminAccountRepository repository;
    private final PasswordEncoder encoder;
    /** Compared when the email is unknown, so both cases take the time of one BCrypt check. */
    private final String dummyHash;

    AdminAuthService(AdminAccountRepository repository, PasswordEncoder encoder) {
        this.repository = repository;
        this.encoder = encoder;
        this.dummyHash = encoder.encode("not-an-admin-password-" + UUID.randomUUID());
    }

    @Transactional(readOnly = true)
    AuthenticatedAdmin login(String rawEmail, String password) {
        String email = normalize(rawEmail);
        var account = email == null ? null : repository.findByEmail(email).orElse(null);
        boolean usable = password != null && PasswordLengthValidator.fitsBcrypt(password);
        boolean matches = encoder.matches(usable ? password : "", account == null ? dummyHash : account.passwordHash());
        if (account == null || !usable || !matches) {
            throw new ApiException(HttpStatus.UNAUTHORIZED, ErrorCode.INVALID_CREDENTIALS, "Invalid credentials");
        }
        log.info("Administrator {} logged in", account.id());
        return new AuthenticatedAdmin(account.id(), account.email());
    }

    /**
     * The terminal command: creates the account or sets a new password.
     *
     * @throws IllegalArgumentException a malformed email or a password of fewer than 12 characters
     */
    @Transactional
    UUID createOrReset(String rawEmail, String password) {
        String email = normalize(rawEmail);
        if (email == null || !EMAIL.matcher(email).matches()) {
            throw new IllegalArgumentException("FULLA_ADMIN_EMAIL is not an email address");
        }
        if (password == null || password.length() < MIN_PASSWORD || !PasswordLengthValidator.fitsBcrypt(password)) {
            throw new IllegalArgumentException("FULLA_ADMIN_PASSWORD must be " + MIN_PASSWORD
                + " to 72 bytes long");
        }
        return repository.upsert(email, encoder.encode(password));
    }

    static String normalize(String rawEmail) {
        if (rawEmail == null || rawEmail.isBlank()) {
            return null;
        }
        return rawEmail.strip().toLowerCase(Locale.ROOT);
    }
}
