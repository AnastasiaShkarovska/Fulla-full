package ua.fulla.payments;

import java.time.Instant;
import java.util.Collection;
import java.util.Collections;
import java.util.HashMap;
import java.util.LinkedHashMap;
import java.util.Map;
import java.util.Objects;
import java.util.Optional;
import java.util.UUID;
import java.util.regex.Pattern;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import ua.fulla.common.ApiException;
import ua.fulla.common.ErrorCode;

/**
 * «Оплата» of the brand cabinet (ADR-0033): the brand's own LiqPay keys, the sandbox switch and
 * cash on delivery. The private key is encrypted before it is stored (KeyCipher) and leaves the
 * server only as a mask. Also answers, for the cart and the checkout, how each brand can be paid.
 */
@Service
public class BrandPaymentSettingsService {

    private static final Logger log = LoggerFactory.getLogger(BrandPaymentSettingsService.class);
    /** LiqPay keys: letters, digits and «_» (e.g. {@code sandbox_i12345678}). */
    private static final Pattern PUBLIC_KEY = Pattern.compile("[A-Za-z0-9_]{4,100}");
    private static final Pattern PRIVATE_KEY = Pattern.compile("[A-Za-z0-9_+/=-]{8,200}");

    enum Status { NOT_CONFIGURED, NOT_VERIFIED, VERIFIED, ERROR }

    /** The JSON of GET / PUT /api/brand/payment-settings. The private key only as a mask. */
    record View(String provider, String publicKey, String privateKeyMask, boolean sandbox, boolean codEnabled,
            Status status, Instant verifiedAt, Instant updatedAt, boolean cardPayments) {}

    /** PUT body. {@code privateKey} blank = keep the stored one; both keys blank = remove them. */
    record SaveRequest(String publicKey, String privateKey, Boolean sandbox, Boolean codEnabled) {}

    private final BrandPaymentSettingsRepository repository;
    private final KeyCipher cipher;
    private final LiqPayKeyCheck keyCheck;
    private final PaymentProperties properties;

    BrandPaymentSettingsService(BrandPaymentSettingsRepository repository, KeyCipher cipher, LiqPayKeyCheck keyCheck,
            PaymentProperties properties) {
        this.repository = repository;
        this.cipher = cipher;
        this.keyCheck = keyCheck;
        this.properties = properties;
    }

    @Transactional(readOnly = true)
    View view(UUID brandId) {
        return toView(repository.find(brandId).orElse(null));
    }

    @Transactional
    View save(UUID brandId, SaveRequest request) {
        BrandPaymentSettingsRepository.Row current = repository.find(brandId).orElse(null);
        String publicKey = request.publicKey() == null ? "" : request.publicKey().strip();
        String privateKey = request.privateKey() == null ? "" : request.privateKey().strip();
        boolean sandbox = request.sandbox() == null ? current == null || current.sandbox() : request.sandbox();
        boolean cod = request.codEnabled() == null ? current != null && current.codEnabled() : request.codEnabled();

        Map<String, ErrorCode> fields = new LinkedHashMap<>();
        String storedPublic;
        String storedPrivate;
        boolean keysChanged;
        if (publicKey.isEmpty() && privateKey.isEmpty()) {
            // Both fields empty: the brand removes its keys (cards are no longer taken).
            storedPublic = null;
            storedPrivate = null;
            keysChanged = current != null && current.publicKey() != null;
        } else {
            if (!PUBLIC_KEY.matcher(publicKey).matches()) {
                fields.put("publicKey", ErrorCode.PAYMENT_SETTINGS_INVALID);
            }
            boolean keepPrivate = privateKey.isEmpty() && current != null && current.privateKeyEncrypted() != null;
            if (!keepPrivate && !PRIVATE_KEY.matcher(privateKey).matches()) {
                fields.put("privateKey", ErrorCode.PAYMENT_SETTINGS_INVALID);
            }
            if (!fields.isEmpty()) {
                throw new ApiException(HttpStatus.BAD_REQUEST, ErrorCode.PAYMENT_SETTINGS_INVALID,
                    "LiqPay keys are letters, digits and _", fields);
            }
            storedPublic = publicKey;
            storedPrivate = keepPrivate ? current.privateKeyEncrypted() : cipher.encrypt(privateKey);
            keysChanged = current == null || !publicKey.equals(current.publicKey()) || !keepPrivate;
        }
        repository.save(brandId, storedPublic, storedPrivate, sandbox, cod, keysChanged);
        log.info("Brand {} saved its payment settings (keys changed: {}, sandbox: {}, COD: {})",
            brandId, keysChanged, sandbox, cod);
        return view(brandId);
    }

    /**
     * «Перевірити ключі»: a test request to LiqPay with the stored keys.
     *
     * @throws ApiException 409 PAYMENT_SETTINGS_INVALID without keys, 409 PAYMENT_KEYS_INVALID when
     *                      LiqPay refuses them, 503 when LiqPay can't be reached (nothing changes)
     */
    @Transactional(noRollbackFor = KeysRejected.class)
    View verify(UUID brandId) {
        BrandPaymentSettingsRepository.Row row = repository.find(brandId)
            .filter(r -> r.publicKey() != null)
            .orElseThrow(() -> new ApiException(HttpStatus.CONFLICT, ErrorCode.PAYMENT_SETTINGS_INVALID,
                "Save the keys first"));
        LiqPayKeyCheck.Result result = keyCheck.check(row.publicKey(), cipher.decrypt(row.privateKeyEncrypted()));
        if (result == LiqPayKeyCheck.Result.UNREACHABLE) {
            throw new ApiException(HttpStatus.SERVICE_UNAVAILABLE, ErrorCode.SERVICE_UNAVAILABLE,
                "LiqPay did not answer, try again later");
        }
        boolean valid = result == LiqPayKeyCheck.Result.VALID;
        repository.recordCheck(brandId, row.publicKey(), row.privateKeyEncrypted(), valid);
        if (!valid) {
            // Thrown after the failure was written: the transaction must still commit it.
            throw new KeysRejected();
        }
        return view(brandId);
    }

    /** The answer of a failed check; {@code noRollbackFor} keeps the written verify_failed_at. */
    static final class KeysRejected extends ApiException {
        KeysRejected() {
            super(HttpStatus.CONFLICT, ErrorCode.PAYMENT_KEYS_INVALID, "LiqPay did not accept the keys");
        }
    }

    /**
     * How each brand can be paid. A null ID (a dev demo import card, ADR-0014) takes cards only
     * with the fake provider.
     */
    @Transactional(readOnly = true)
    public Map<UUID, PaymentCapability> capabilities(Collection<UUID> brandIds) {
        boolean fake = fakeProvider();
        Map<UUID, BrandPaymentSettingsRepository.Capability> rows =
            repository.capabilities(brandIds.stream().filter(Objects::nonNull).distinct().toList());
        Map<UUID, PaymentCapability> result = new HashMap<>();
        for (UUID id : brandIds) {
            BrandPaymentSettingsRepository.Capability row = id == null ? null : rows.get(id);
            result.put(id, new PaymentCapability(fake || (row != null && row.verified()),
                row != null && row.codEnabled()));
        }
        return result;
    }

    @Transactional(readOnly = true)
    public PaymentCapability capability(UUID brandId) {
        return capabilities(Collections.singletonList(brandId)).getOrDefault(brandId, PaymentCapability.NONE);
    }

    /** The brand's keys for one payment call; empty without keys. Never logged. */
    Optional<PaymentProvider.MerchantKeys> keys(UUID brandId) {
        return repository.find(brandId)
            .filter(r -> r.publicKey() != null)
            .map(r -> new PaymentProvider.MerchantKeys(r.publicKey(), cipher.decrypt(r.privateKeyEncrypted()),
                r.sandbox()));
    }

    /** Verified keys only: what a new payment is signed with. */
    Optional<PaymentProvider.MerchantKeys> verifiedKeys(UUID brandId) {
        return repository.find(brandId)
            .filter(r -> r.publicKey() != null && r.verifiedAt() != null)
            .map(r -> new PaymentProvider.MerchantKeys(r.publicKey(), cipher.decrypt(r.privateKeyEncrypted()),
                r.sandbox()));
    }

    boolean fakeProvider() {
        return "fake".equals(properties.provider());
    }

    private View toView(BrandPaymentSettingsRepository.Row row) {
        boolean fake = fakeProvider();
        if (row == null) {
            return new View("LIQPAY", null, null, true, false, Status.NOT_CONFIGURED, null, null, fake);
        }
        Status status = row.publicKey() == null ? Status.NOT_CONFIGURED
            : row.verifiedAt() != null ? Status.VERIFIED
            : row.verifyFailedAt() != null ? Status.ERROR
            : Status.NOT_VERIFIED;
        String mask = row.privateKeyEncrypted() == null ? null : mask(cipher.decrypt(row.privateKeyEncrypted()));
        return new View("LIQPAY", row.publicKey(), mask, row.sandbox(), row.codEnabled(), status, row.verifiedAt(),
            row.updatedAt(), fake || row.verifiedAt() != null);
    }

    /** «••••v9fw»: only the last 4 characters. */
    static String mask(String key) {
        return "••••" + (key.length() <= 4 ? "" : key.substring(key.length() - 4));
    }
}
