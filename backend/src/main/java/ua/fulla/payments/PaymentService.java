package ua.fulla.payments;

import java.util.List;
import java.util.Map;
import java.util.UUID;
import java.util.function.Function;
import java.util.stream.Collectors;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.boot.context.properties.EnableConfigurationProperties;
import org.springframework.context.ApplicationEventPublisher;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import ua.fulla.common.ApiException;
import ua.fulla.common.CheckoutProperties;
import ua.fulla.common.ErrorCode;

/**
 * Card payments of brand orders (ADR-0029, ADR-0033): each brand's part is paid separately, into
 * that brand's own LiqPay, and its callback is checked with that brand's private key. Idempotent:
 * an event already received changes nothing; a status only moves along PENDING → PAID / FAILED,
 * FAILED → PAID (a retry that succeeded), PAID → REFUNDED. Logs IDs and statuses, never the
 * callback body or a key.
 */
@Service
@EnableConfigurationProperties(PaymentProperties.class)
public class PaymentService {

    private static final Logger log = LoggerFactory.getLogger(PaymentService.class);

    /**
     * One brand's part to pay: {@code index} of {@code count} parts of the order (for «Оплата 1 з 2»).
     */
    public record BrandPaymentStart(UUID orderId, UUID brandOrderId, UUID brandId, String orderNumber,
            String brandName, int amountUah, int index, int count) {}

    private final PaymentRepository repository;
    private final Map<String, PaymentProvider> providers;
    private final PaymentProperties properties;
    private final CheckoutProperties checkout;
    private final BrandPaymentSettingsService settings;
    private final ApplicationEventPublisher events;

    PaymentService(PaymentRepository repository, List<PaymentProvider> providers, PaymentProperties properties,
            CheckoutProperties checkout, BrandPaymentSettingsService settings, ApplicationEventPublisher events) {
        this.repository = repository;
        this.providers = providers.stream().collect(Collectors.toMap(PaymentProvider::code, Function.identity()));
        this.properties = properties;
        this.checkout = checkout;
        this.settings = settings;
        this.events = events;
        if (!this.providers.containsKey(properties.provider())) {
            throw new IllegalStateException("fulla.payments.provider must be one of " + this.providers.keySet());
        }
    }

    /**
     * A new payment of one brand order with the configured provider, signed with the brand's
     * verified keys; where to send the buyer.
     *
     * @throws ApiException 409 PAYMENT_NOT_CONFIGURED when the brand has no verified keys (LiqPay)
     */
    @Transactional
    public PaymentRedirect start(BrandPaymentStart part) {
        PaymentProvider provider = providers.get(properties.provider());
        PaymentProvider.MerchantKeys keys = null;
        if (!"fake".equals(provider.code())) {
            keys = settings.verifiedKeys(part.brandId()).orElseThrow(() -> new ApiException(HttpStatus.CONFLICT,
                ErrorCode.PAYMENT_NOT_CONFIGURED, "The brand can't take card payments"));
        }
        UUID paymentId = repository.insert(part.orderId(), part.brandOrderId(), part.brandId(), provider.code(),
            part.amountUah());
        log.info("Payment {} of order {} (brand order {}) started with {} ({} UAH)", paymentId, part.orderNumber(),
            part.brandOrderId(), provider.code(), part.amountUah());
        String base = checkout.publicBaseUrl().replaceAll("/+$", "");
        String description = "FULLA, замовлення " + part.orderNumber() + ", " + part.brandName()
            + (part.count() > 1 ? " (оплата " + part.index() + " з " + part.count() + ")" : "");
        return provider.start(new PaymentProvider.PaymentStart(paymentId, part.brandOrderId(), part.orderNumber(),
            part.amountUah(), description,
            base + "/checkout/return?order=" + part.orderNumber() + "&part=" + part.brandOrderId(),
            properties.callbackBaseUrl().replaceAll("/+$", "") + "/api/payments/" + provider.code() + "/callback/"
                + part.brandOrderId()), keys);
    }

    /**
     * A callback of the provider {@code providerCode} about the brand order {@code brandOrderId}
     * (the path of the callback URL). The signature is checked with that brand's private key, the
     * payment must belong to that brand order and the paid amount must be its amount.
     *
     * @throws ApiException 400 PAYMENT_SIGNATURE_INVALID when the signature does not match (another
     *                      brand's key included) or the payment is of another brand order
     */
    @Transactional
    public void handleCallback(String providerCode, UUID brandOrderId, Map<String, String> params) {
        PaymentProvider provider = providers.get(providerCode);
        if (provider == null) {
            throw new ApiException(HttpStatus.NOT_FOUND, ErrorCode.NOT_FOUND, "Unknown payment provider");
        }
        PaymentProvider.MerchantKeys keys = null;
        if (!"fake".equals(providerCode)) {
            keys = repository.brandOfBrandOrder(brandOrderId).flatMap(settings::keys)
                .orElseThrow(() -> rejected(providerCode, "no keys for brand order " + brandOrderId));
        }
        PaymentProvider.Callback callback;
        try {
            callback = provider.verify(params, keys);
        } catch (PaymentProvider.InvalidSignatureException e) {
            throw rejected(providerCode, e.getMessage());
        }
        PaymentRepository.Payment payment = repository.find(callback.paymentId()).orElse(null);
        if (payment == null || !payment.provider().equals(providerCode)) {
            log.warn("A {} callback for an unknown payment {}: ignored", providerCode, callback.paymentId());
            return;
        }
        if (payment.brandOrderId() == null || !payment.brandOrderId().equals(brandOrderId)) {
            // Signed with one brand's key but about another brand's payment.
            throw rejected(providerCode, "payment " + payment.id() + " is not of brand order " + brandOrderId);
        }
        if (!repository.recordEvent(payment.id(), providerCode, callback.eventKey(), callback.reportedStatus())) {
            log.info("Payment {}: event {} received again, ignored", payment.id(), callback.eventKey());
            return;
        }
        log.info("Payment {}: {} reports {}", payment.id(), providerCode, callback.reportedStatus());
        PaymentOutcome outcome = callback.outcome();
        if (outcome == PaymentOutcome.REFUNDED && payment.refundedUah() > 0) {
            // LiqPay's own report of a refund FULLA made for a return (ADR-0034): the return
            // already counted it; the rest of the brand order stays delivered and paid.
            log.info("Payment {}: {} reports a refund made for a return, nothing else changes", payment.id(),
                providerCode);
            return;
        }
        if (outcome == PaymentOutcome.PAID
                && (callback.amountUah() == null || callback.amountUah() != payment.amountUah())) {
            log.error("Payment {}: paid {} UAH instead of {}: not counted as paid, check it by hand",
                payment.id(), callback.amountUah(), payment.amountUah());
            return;
        }
        boolean changed = switch (outcome) {
            case PAID -> repository.changeStatus(payment.id(), "paid", callback.providerPaymentId(), "pending", "failed");
            case FAILED -> repository.changeStatus(payment.id(), "failed", callback.providerPaymentId(), "pending");
            case REFUNDED -> repository.changeStatus(payment.id(), "refunded", callback.providerPaymentId(), "paid");
            case PENDING -> false;
        };
        if (changed) {
            events.publishEvent(new PaymentOutcomeEvent(payment.orderId(), payment.brandOrderId(), payment.id(),
                outcome, payment.amountUah()));
        }
    }

    /** What one refund attempt for a return did (ADR-0034). */
    public enum RefundStatus { SUCCESS, FAILED, UNKNOWN }

    /**
     * @param paymentId the payment refunded from; null when there was none to refund from
     * @param amountUah what was asked back (capped at what is left of the payment)
     * @param response  the provider's answer, or FULLA's own reason when nothing was sent; never a key
     */
    public record RefundAttempt(UUID paymentId, int amountUah, RefundStatus status, String response) {}

    /**
     * Gives back up to {@code amountUah} of the paid card payment of a brand order (ADR-0034), with
     * the provider it was paid with and the keys of the brand that was paid. Not in a transaction:
     * the caller commits its own state before and after the network call. Logs IDs, amounts and
     * the outcome only.
     */
    public RefundAttempt refund(UUID brandOrderId, int amountUah) {
        PaymentRepository.Payment payment = repository.paidOfBrandOrder(brandOrderId).orElse(null);
        if (payment == null) {
            log.warn("Refund for brand order {}: no paid card payment", brandOrderId);
            return new RefundAttempt(null, amountUah, RefundStatus.FAILED, "{\"fulla\":\"no paid card payment\"}");
        }
        int amount = Math.min(amountUah, payment.amountUah() - payment.refundedUah());
        if (amount <= 0) {
            log.warn("Refund for brand order {}: payment {} has nothing left to refund", brandOrderId, payment.id());
            return new RefundAttempt(payment.id(), 0, RefundStatus.FAILED, "{\"fulla\":\"nothing left to refund\"}");
        }
        PaymentProvider provider = providers.get(payment.provider());
        PaymentProvider.MerchantKeys keys = null;
        if (provider == null) {
            return new RefundAttempt(payment.id(), amount, RefundStatus.FAILED, "{\"fulla\":\"unknown provider\"}");
        }
        if (!"fake".equals(provider.code())) {
            keys = settings.keys(payment.brandId()).orElse(null);
            if (keys == null) {
                log.warn("Refund for brand order {}: the brand has no LiqPay keys", brandOrderId);
                return new RefundAttempt(payment.id(), amount, RefundStatus.FAILED, "{\"fulla\":\"no brand keys\"}");
            }
        }
        PaymentProvider.RefundResult result =
            provider.refund(new PaymentProvider.RefundRequest(payment.id(), amount), keys);
        RefundStatus status = switch (result.outcome()) {
            case SUCCESS -> RefundStatus.SUCCESS;
            case FAILED -> RefundStatus.FAILED;
            case UNKNOWN -> RefundStatus.UNKNOWN;
        };
        if (status == RefundStatus.SUCCESS && !repository.addRefunded(payment.id(), amount)) {
            log.error("Payment {}: refunded {} UAH, more than was left: check it by hand", payment.id(), amount);
        }
        log.info("Refund of {} UAH from payment {} (brand order {}): {}", amount, payment.id(), brandOrderId, status);
        return new RefundAttempt(payment.id(), amount, status, result.response());
    }

    private static ApiException rejected(String providerCode, String reason) {
        log.warn("Rejected a {} callback: {}", providerCode, reason);
        return new ApiException(HttpStatus.BAD_REQUEST, ErrorCode.PAYMENT_SIGNATURE_INVALID, "Invalid signature");
    }

    /** The fake provider's page: «Оплата успішна» / «Оплата не пройшла». 404 with a real provider. */
    @Transactional
    public void completeFake(UUID paymentId, boolean success) {
        if (!"fake".equals(properties.provider())) {
            throw new ApiException(HttpStatus.NOT_FOUND, ErrorCode.NOT_FOUND, "No such resource");
        }
        PaymentRepository.Payment payment = repository.find(paymentId)
            .orElseThrow(() -> new ApiException(HttpStatus.NOT_FOUND, ErrorCode.NOT_FOUND, "Unknown payment"));
        FakePaymentProvider fake = (FakePaymentProvider) providers.get("fake");
        handleCallback("fake", payment.brandOrderId(), fake.callbackFor(payment.id(), success, payment.amountUah()));
    }
}
