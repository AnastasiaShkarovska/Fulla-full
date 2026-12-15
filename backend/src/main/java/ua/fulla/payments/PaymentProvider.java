package ua.fulla.payments;

import java.util.Map;
import java.util.UUID;

/**
 * A card payment provider (ADR-0029, ADR-0033): {@link LiqPayProvider} with the keys of the brand
 * whose part is paid, and {@link FakePaymentProvider} for development and tests. The buyer pays
 * on the provider's page; FULLA never sees card data. The provider reports the result to our
 * callback URL, signed with the same brand's private key.
 */
interface PaymentProvider {

    /** {@code liqpay} or {@code fake}: the value of {@code fulla.payments.provider}. */
    String code();

    /**
     * Where to send the buyer to pay (a page of the provider). Must not call the network.
     *
     * @param keys the brand's merchant keys; null for the fake provider
     */
    PaymentRedirect start(PaymentStart payment, MerchantKeys keys);

    /**
     * Checks the signature of a callback with the brand's keys and reads it.
     *
     * @param keys the keys of the brand the callback URL names; null for the fake provider
     * @throws InvalidSignatureException the signature does not match: nothing may be processed
     */
    Callback verify(Map<String, String> params, MerchantKeys keys);

    /** A brand's LiqPay keys, decrypted only for the moment of one call. Never logged. */
    record MerchantKeys(String publicKey, String privateKey, boolean sandbox) {
        @Override
        public String toString() {
            return "MerchantKeys[publicKey=" + publicKey + ", privateKey=****, sandbox=" + sandbox + "]";
        }
    }

    /**
     * What to pay: {@code paymentId} goes to the provider as its order ID; {@code brandOrderId} is
     * the brand's part it pays (ADR-0033).
     */
    record PaymentStart(UUID paymentId, UUID brandOrderId, String orderNumber, int amountUah,
            String description, String resultUrl, String serverUrl) {}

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
