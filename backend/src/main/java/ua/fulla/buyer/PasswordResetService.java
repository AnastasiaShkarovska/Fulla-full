package ua.fulla.buyer;

import java.security.SecureRandom;
import java.time.Duration;
import java.util.Optional;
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
 * «Забули пароль?» of a buyer (api.md §2.3): a 6-digit one-time code, valid for
 * {@code fulla.password-reset.code-ttl} (15 minutes), at most 5 wrong tries. DEMO: no email is
 * sent ({@link DemoPasswordResetMailer} logs the code) and, with
 * {@code fulla.password-reset.demo-code-in-response}, the code comes back in the answer. Brands
 * keep the stub page: this is buyers only.
 */
@Service
class PasswordResetService {

    private final BuyerAccountRepository accounts;
    private final PasswordResetCodeRepository codes;
    private final PasswordResetMailer mailer;
    private final PasswordEncoder passwordEncoder;
    private final AccountSessions accountSessions;
    private final Duration ttl;
    private final boolean demoCodeInResponse;
    private final SecureRandom random = new SecureRandom();

    PasswordResetService(BuyerAccountRepository accounts, PasswordResetCodeRepository codes,
            PasswordResetMailer mailer, PasswordEncoder passwordEncoder, AccountSessions accountSessions,
            @Value("${fulla.password-reset.code-ttl}") Duration ttl,
            @Value("${fulla.password-reset.demo-code-in-response}") boolean demoCodeInResponse) {
        this.accounts = accounts;
        this.codes = codes;
        this.mailer = mailer;
        this.passwordEncoder = passwordEncoder;
        this.accountSessions = accountSessions;
        this.ttl = ttl;
        this.demoCodeInResponse = demoCodeInResponse;
    }

    /**
     * Creates a new code if the (already format-checked) email belongs to a buyer and "sends" it;
     * the buyer's open code ends, so only the newest one works. Returns the code only in DEMO mode
     * and only for an existing account; otherwise empty, the same as for an unknown email.
     */
    @Transactional
    Optional<String> requestReset(String rawEmail) {
        String email = StrictEmailValidator.normalize(rawEmail);
        return accounts.findByEmail(email).flatMap(buyer -> {
            String code = "%06d".formatted(random.nextInt(1_000_000));
            codes.endOpen(buyer.id());
            codes.insert(buyer.id(), passwordEncoder.encode(code), ttl);
            mailer.sendResetCode(email, code);
            return demoCodeInResponse ? Optional.of(code) : Optional.empty();
        });
    }

    /**
     * Sets the new password (format checked on the request) if the code is right, and ends every
     * session of the buyer. Unknown email, no open code (expired, used, replaced, 5 wrong tries) or
     * a wrong code → {@code 400 RESET_CODE_INVALID}; a wrong code is counted (no rollback for it).
     */
    @Transactional(noRollbackFor = ApiException.class)
    void confirmReset(String rawEmail, String code, String newPassword) {
        String email = StrictEmailValidator.normalize(rawEmail);
        UUID buyerId = accounts.findByEmail(email).map(BuyerAccount::id).orElseThrow(PasswordResetService::invalid);
        PasswordResetCodeRepository.OpenCode open = codes.lockOpen(buyerId).orElseThrow(PasswordResetService::invalid);
        if (!passwordEncoder.matches(code.strip(), open.codeHash())) {
            codes.countFailure(open.id());
            throw invalid();
        }
        codes.markUsed(open.id());
        accounts.updatePasswordHash(buyerId, passwordEncoder.encode(newPassword));
        accountSessions.endOthers(SessionAccount.AccountType.BUYER, buyerId, null);
    }

    private static ApiException invalid() {
        return new ApiException(HttpStatus.BAD_REQUEST, ErrorCode.RESET_CODE_INVALID,
            "The reset code is wrong, expired, already used or tried too many times");
    }
}
