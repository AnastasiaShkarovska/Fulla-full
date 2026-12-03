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
 * Card payments of orders (ADR-0029): starts a payment with the configured provider and
 * processes the provider's signed callbacks. Idempotent: an event already received changes
 * nothing; a status only moves along PENDING → PAID / FAILED, FAILED → PAID (a retry that
 * succeeded), PAID → REFUNDED. Logs IDs and statuses, never the callback body.
 */
@Service
@EnableConfigurationProperties(PaymentProperties.class)
public class PaymentService {

    private static final Logger log = LoggerFactory.getLogger(PaymentService.class);

    private final PaymentRepository repository;
    private final Map<String, PaymentProvider> providers;
    private final PaymentProperties properties;
    private final CheckoutProperties checkout;
    private final ApplicationEventPublisher events;

    PaymentService(PaymentRepository repository, List<PaymentProvider> providers, PaymentProperties properties,
            CheckoutProperties checkout, ApplicationEventPublisher events) {
        this.repository = repository;
        this.providers = providers.stream().collect(Collectors.toMap(PaymentProvider::code, Function.identity()));
        this.properties = properties;
        this.checkout = checkout;
        this.events = events;
        if (!this.providers.containsKey(properties.provider())) {
            throw new IllegalStateException("fulla.payments.provider must be one of " + this.providers.keySet());
        }
    }

    /** A new payment of the order with the configured provider; where to send the buyer. */
    @Transactional
    public PaymentRedirect start(UUID orderId, String orderNumber, int amountUah) {
        PaymentProvider provider = providers.get(properties.provider());
        UUID paymentId = repository.insert(orderId, provider.code(), amountUah);
        log.info("Payment {} of order {} started with {} ({} UAH)", paymentId, orderNumber, provider.code(), amountUah);
        String base = checkout.publicBaseUrl().replaceAll("/+$", "");
        return provider.start(new PaymentProvider.PaymentStart(paymentId, orderNumber, amountUah,
            "FULLA, замовлення " + orderNumber,
            base + "/checkout/return?order=" + orderNumber,
            properties.callbackBaseUrl().replaceAll("/+$", "") + "/api/payments/" + provider.code() + "/callback"));
    }

    /**
     * A callback of the provider {@code providerCode}.
     *
     * @throws ApiException 400 PAYMENT_SIGNATURE_INVALID when the signature does not match
     */
    @Transactional
    public void handleCallback(String providerCode, Map<String, String> params) {
        PaymentProvider provider = providers.get(providerCode);
        if (provider == null) {
            throw new ApiException(HttpStatus.NOT_FOUND, ErrorCode.NOT_FOUND, "Unknown payment provider");
        }
        PaymentProvider.Callback callback;
        try {
            callback = provider.verify(params);
        } catch (PaymentProvider.InvalidSignatureException e) {
            log.warn("Rejected a {} callback: {}", providerCode, e.getMessage());
            throw new ApiException(HttpStatus.BAD_REQUEST, ErrorCode.PAYMENT_SIGNATURE_INVALID, "Invalid signature");
        }
        PaymentRepository.Payment payment = repository.find(callback.paymentId()).orElse(null);
        if (payment == null || !payment.provider().equals(providerCode)) {
            log.warn("A {} callback for an unknown payment {}: ignored", providerCode, callback.paymentId());
            return;
        }
        if (!repository.recordEvent(payment.id(), providerCode, callback.eventKey(), callback.reportedStatus())) {
            log.info("Payment {}: event {} received again, ignored", payment.id(), callback.eventKey());
            return;
        }
        log.info("Payment {}: {} reports {}", payment.id(), providerCode, callback.reportedStatus());
        PaymentOutcome outcome = callback.outcome();
        if (outcome == PaymentOutcome.PAID && callback.amountUah() != null && callback.amountUah() != payment.amountUah()) {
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
            events.publishEvent(new PaymentOutcomeEvent(payment.orderId(), payment.id(), outcome));
        }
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
        handleCallback("fake", fake.callbackFor(payment.id(), success, payment.amountUah()));
    }
}
