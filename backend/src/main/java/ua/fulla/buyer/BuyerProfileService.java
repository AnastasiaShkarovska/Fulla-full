package ua.fulla.buyer;

import java.time.LocalDate;
import java.util.LinkedHashMap;
import java.util.Map;
import java.util.Objects;
import java.util.UUID;
import org.springframework.dao.DuplicateKeyException;
import org.springframework.http.HttpStatus;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.stereotype.Service;
import ua.fulla.common.ApiException;
import ua.fulla.common.BirthDate;
import ua.fulla.common.DisplayName;
import ua.fulla.common.ErrorCode;
import ua.fulla.common.LoginId;
import ua.fulla.common.PasswordLengthValidator;
import ua.fulla.common.StrictEmailValidator;
import ua.fulla.common.UnicodeText;

/**
 * The buyer changes their own data (api.md §2.3): name, email, phone ({@code PATCH
 * /api/me/profile}) and the password ({@code POST /api/me/password}). The formats are already
 * checked by Bean Validation on the request records; here come the rules that need the account.
 */
@Service
class BuyerProfileService {

    private final BuyerAccountRepository repository;
    private final PasswordEncoder passwordEncoder;

    BuyerProfileService(BuyerAccountRepository repository, PasswordEncoder passwordEncoder) {
        this.repository = repository;
        this.passwordEncoder = passwordEncoder;
    }

    /**
     * Saves name, email, phone and the optional date of birth (ADR-0027; null or blank clears it,
     * the rule is checked by {@code @BirthDate} on the request; no password needed). Blank email or phone = none, but one of them must stay
     * (ADR-0016) → {@code 400 VALIDATION_FAILED} on both fields. A changed email or phone needs the
     * current password: missing → {@code 400 VALIDATION_FAILED}, wrong → {@code 401
     * WRONG_PASSWORD}, both on {@code fields.currentPassword}. A taken email or phone →
     * {@code 409 EMAIL_TAKEN_OR_INVALID} on that field: the buyer is logged in, so here the answer
     * may say which one.
     */
    BuyerAccount updateProfile(UUID buyerId, String rawName, String rawEmail, String rawPhone,
            String rawBirthDate, String currentPassword) {
        BuyerAccount account = find(buyerId);
        String name = DisplayName.Validator.normalize(rawName);
        String email = UnicodeText.isBlank(rawEmail) ? null : StrictEmailValidator.normalize(rawEmail);
        String phone = UnicodeText.isBlank(rawPhone) ? null : LoginId.parse(rawPhone).value();
        if (email == null && phone == null) {
            Map<String, ErrorCode> fields = new LinkedHashMap<>();
            fields.put("email", ErrorCode.VALIDATION_FAILED);
            fields.put("phone", ErrorCode.VALIDATION_FAILED);
            throw new ApiException(HttpStatus.BAD_REQUEST, ErrorCode.VALIDATION_FAILED,
                "give an email or a phone (or both)", fields);
        }
        boolean loginChanged = !Objects.equals(email, account.email()) || !Objects.equals(phone, account.phone());
        if (loginChanged) {
            requireCurrentPassword(account, currentPassword);
        }
        try {
            LocalDate birthDate = UnicodeText.isBlank(rawBirthDate) ? null
                : BirthDate.Validator.parse(rawBirthDate).orElseThrow();
            repository.updateProfile(buyerId, name, email, phone, birthDate);
        } catch (DuplicateKeyException e) {
            // By the unique index's name (data-model.md §2.5); the SQL text in the message names both columns.
            String field = String.valueOf(e.getMessage()).contains("buyer_accounts_phone_uk") ? "phone" : "email";
            throw new ApiException(HttpStatus.CONFLICT, ErrorCode.EMAIL_TAKEN_OR_INVALID,
                field + " is already used by another account", Map.of(field, ErrorCode.EMAIL_TAKEN_OR_INVALID));
        }
        return find(buyerId);
    }

    /**
     * A new password with the registration rules (checked on the request record). The current
     * one must be right: wrong → {@code 401 WRONG_PASSWORD} on {@code fields.currentPassword}.
     */
    void changePassword(UUID buyerId, String currentPassword, String newPassword) {
        BuyerAccount account = find(buyerId);
        requireCurrentPassword(account, currentPassword);
        repository.updatePasswordHash(buyerId, passwordEncoder.encode(newPassword));
    }

    private void requireCurrentPassword(BuyerAccount account, String password) {
        if (password == null || password.isEmpty()) {
            throw new ApiException(HttpStatus.BAD_REQUEST, ErrorCode.VALIDATION_FAILED,
                "the current password is required to change the email or phone",
                Map.of("currentPassword", ErrorCode.VALIDATION_FAILED));
        }
        boolean matches = PasswordLengthValidator.fitsBcrypt(password)
            && passwordEncoder.matches(password, account.passwordHash());
        if (!matches) {
            // Not UNAUTHENTICATED: the session stays, the client does not send the buyer to /login.
            throw new ApiException(HttpStatus.UNAUTHORIZED, ErrorCode.WRONG_PASSWORD, "Wrong current password",
                Map.of("currentPassword", ErrorCode.WRONG_PASSWORD));
        }
    }

    private BuyerAccount find(UUID buyerId) {
        return repository.findById(buyerId)
            .orElseThrow(() -> new ApiException(HttpStatus.UNAUTHORIZED, ErrorCode.UNAUTHENTICATED,
                "The session's buyer account does not exist"));
    }
}
