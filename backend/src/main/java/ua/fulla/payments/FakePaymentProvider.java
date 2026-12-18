package ua.fulla.payments;

import java.net.URLEncoder;
import java.nio.charset.StandardCharsets;
import java.security.InvalidKeyException;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.security.SecureRandom;
import java.util.Arrays;
import java.util.Base64;
import java.util.Map;
import java.util.UUID;
import javax.crypto.Mac;
import javax.crypto.spec.SecretKeySpec;
import org.springframework.core.env.Environment;
import org.springframework.stereotype.Component;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.json.JsonMapper;

/**
 * The local payment page for development and tests (ADR-0029): /checkout/pay/fake shows
 * «Оплата успішна» / «Оплата не пройшла»; the choice comes back as a callback signed with
 * HMAC-SHA256, through the same path as a real one. Refuses to start in the {@code prod} profile.
 * It needs no brand keys, so in development every brand takes cards (ADR-0033).
 */
@Component
class FakePaymentProvider implements PaymentProvider {

    private static final JsonMapper JSON = JsonMapper.builder().build();

    private final byte[] secret;

    FakePaymentProvider(PaymentProperties properties, Environment environment) {
        if ("fake".equals(properties.provider()) && Arrays.asList(environment.getActiveProfiles()).contains("prod")) {
            throw new IllegalStateException("fulla.payments.provider=fake is not allowed in the prod profile");
        }
        String configured = properties.fake().secret();
        if (configured.isBlank()) {
            this.secret = new byte[32];
            new SecureRandom().nextBytes(this.secret);
        } else {
            this.secret = configured.getBytes(StandardCharsets.UTF_8);
        }
    }

    @Override
    public String code() {
        return "fake";
    }

    @Override
    public PaymentRedirect start(PaymentStart payment, MerchantKeys keys) {
        String url = "/checkout/pay/fake?payment=" + payment.paymentId()
            + "&order=" + URLEncoder.encode(payment.orderNumber(), StandardCharsets.UTF_8)
            + "&part=" + payment.brandOrderId()
            + "&amount=" + payment.amountUah()
            + "&label=" + URLEncoder.encode(payment.description(), StandardCharsets.UTF_8);
        return new PaymentRedirect(url, "GET", Map.of());
    }

    /** The callback the fake page triggers: what a provider would POST to us. */
    Map<String, String> callbackFor(UUID paymentId, boolean success, int amountUah) {
        String status = success ? "success" : "failure";
        String json = JSON.writeValueAsString(Map.of(
            "payment_id", paymentId.toString(), "status", status, "amount", amountUah,
            "event", UUID.randomUUID().toString()));
        String data = Base64.getEncoder().encodeToString(json.getBytes(StandardCharsets.UTF_8));
        return Map.of("data", data, "signature", sign(data));
    }

    @Override
    public Callback verify(Map<String, String> params, MerchantKeys keys) {
        String data = params.get("data");
        String signature = params.get("signature");
        if (data == null || signature == null
                || !MessageDigest.isEqual(sign(data).getBytes(StandardCharsets.US_ASCII),
                    signature.getBytes(StandardCharsets.US_ASCII))) {
            throw new InvalidSignatureException("Fake payment signature does not match");
        }
        JsonNode body = JSON.readTree(Base64.getDecoder().decode(data));
        UUID paymentId = UUID.fromString(body.path("payment_id").asString());
        String status = body.path("status").asString();
        PaymentOutcome outcome = "success".equals(status) ? PaymentOutcome.PAID : PaymentOutcome.FAILED;
        return new Callback(paymentId, body.path("event").asString(), outcome, status,
            body.path("amount").asInt(), "fake-" + body.path("event").asString());
    }

    /** The fake page has no money: a refund always succeeds and nothing is called (ADR-0034). */
    @Override
    public RefundResult refund(RefundRequest refund, MerchantKeys keys) {
        return new RefundResult(RefundOutcome.SUCCESS,
            "{\"result\":\"ok\",\"status\":\"reversed\",\"provider\":\"fake\",\"amount\":" + refund.amountUah() + "}");
    }

    private String sign(String data) {
        try {
            Mac mac = Mac.getInstance("HmacSHA256");
            mac.init(new SecretKeySpec(secret, "HmacSHA256"));
            return Base64.getEncoder().encodeToString(mac.doFinal(data.getBytes(StandardCharsets.UTF_8)));
        } catch (NoSuchAlgorithmException | InvalidKeyException e) {
            throw new IllegalStateException(e);
        }
    }
}
