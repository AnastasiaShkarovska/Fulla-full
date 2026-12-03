package ua.fulla.payments;

import java.util.Map;
import java.util.UUID;

/**
 * A card payment provider (ADR-0029): {@link LiqPayProvider} (sandbox until a contract exists)
 * and {@link FakePaymentProvider} for development and tests. The buyer pays on the provider's
 * page; FULLA never sees card data. The provider reports the result to our callback URL, signed.
 */
interface PaymentProvider {

    /** {@code liqpay} or {@code fake}: the value of {@code fulla.payments.provider}. */
    String code();

    /** Where to send the buyer to pay (a page of the provider). Must not call the network. */
    PaymentRedirect start(PaymentStart payment);

    /**
     * Checks the signature of a callback and reads it.
     *
     * @throws InvalidSignatureException the signature does not match: nothing may be processed
     */
    Callback verify(Map<String, String> params);

    /** What to pay: {@code paymentId} goes to the provider as its order ID. */
    record PaymentStart(UUID paymentId, String orderNumber, int amountUah, String description,
            String resultUrl, String serverUrl) {}

    /**
     * A verified callback.
     *
     * @param eventKey          the same for a repeated delivery of the same event (idempotency)
     * @param amountUah         the paid amount the provider reports; null when it says none
     * @param providerPaymentId the provider's transaction ID, if any
     */
    record Callback(UUID paymentId, String eventKey, PaymentOutcome outcome, String reportedStatus,
            Integer amountUah, String providerPaymentId) {}

    class InvalidSignatureException extends RuntimeException {
        InvalidSignatureException(String message) {
            super(message);
        }
    }
}
