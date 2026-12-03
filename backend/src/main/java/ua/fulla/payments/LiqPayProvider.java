package ua.fulla.payments;

import java.math.BigDecimal;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.util.Base64;
import java.util.LinkedHashMap;
import java.util.Map;
import java.util.UUID;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Component;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.json.JsonMapper;
import ua.fulla.common.ApiException;
import ua.fulla.common.ErrorCode;

/**
 * LiqPay Checkout API v3 (ADR-0029): the buyer's browser POSTs {@code data} + {@code signature}
 * to the LiqPay page; LiqPay POSTs the same pair to our {@code server_url}.
 * {@code data} = base64(JSON), {@code signature} = base64(sha1(private_key + data + private_key)).
 * Sandbox ({@code sandbox=1}) by default: test cards, no money moves.
 */
@Component
class LiqPayProvider implements PaymentProvider {

    private static final JsonMapper JSON = JsonMapper.builder().build();

    private final PaymentProperties.LiqPay config;

    LiqPayProvider(PaymentProperties properties) {
        this.config = properties.liqpay();
    }

    @Override
    public String code() {
        return "liqpay";
    }

    @Override
    public PaymentRedirect start(PaymentStart payment) {
        if (!config.configured()) {
            // The keys come only from the env (LIQPAY_PUBLIC_KEY / LIQPAY_PRIVATE_KEY).
            throw new ApiException(HttpStatus.SERVICE_UNAVAILABLE, ErrorCode.SERVICE_UNAVAILABLE,
                "LiqPay keys are not configured");
        }
        Map<String, Object> params = new LinkedHashMap<>();
        params.put("version", 3);
        params.put("public_key", config.publicKey());
        params.put("action", "pay");
        params.put("amount", payment.amountUah());
        params.put("currency", "UAH");
        params.put("description", payment.description());
        params.put("order_id", payment.paymentId().toString());
        params.put("result_url", payment.resultUrl());
        params.put("server_url", payment.serverUrl());
        params.put("language", "uk");
        if (config.sandbox()) {
            params.put("sandbox", "1");
        }
        String data = Base64.getEncoder().encodeToString(JSON.writeValueAsString(params).getBytes(StandardCharsets.UTF_8));
        return new PaymentRedirect(config.checkoutUrl(), "POST", Map.of("data", data, "signature", sign(data)));
    }

    @Override
    public Callback verify(Map<String, String> params) {
        String data = params.get("data");
        String signature = params.get("signature");
        if (!config.configured() || data == null || signature == null
                || !MessageDigest.isEqual(sign(data).getBytes(StandardCharsets.US_ASCII),
                    signature.getBytes(StandardCharsets.US_ASCII))) {
            throw new InvalidSignatureException("LiqPay signature does not match");
        }
        JsonNode body;
        UUID paymentId;
        try {
            body = JSON.readTree(Base64.getDecoder().decode(data));
            paymentId = UUID.fromString(body.path("order_id").asString());
        } catch (RuntimeException e) {
            throw new InvalidSignatureException("LiqPay data is not readable");
        }
        String status = body.path("status").asString();
        String providerId = body.path("payment_id").isMissingNode() ? null : body.path("payment_id").asString();
        Integer amount = null;
        if (body.has("amount") && "UAH".equals(body.path("currency").asString())) {
            BigDecimal value = new BigDecimal(body.path("amount").asString());
            amount = value.stripTrailingZeros().scale() <= 0 ? value.intValueExact() : -1;
        }
        String key = (providerId == null || providerId.isBlank() ? paymentId.toString() : providerId) + ":" + status;
        return new Callback(paymentId, key, outcome(status), status, amount, providerId);
    }

    private PaymentOutcome outcome(String status) {
        return switch (status) {
            case "success" -> PaymentOutcome.PAID;
            // A test payment counts only while we work in the sandbox.
            case "sandbox" -> config.sandbox() ? PaymentOutcome.PAID : PaymentOutcome.PENDING;
            case "failure", "error" -> PaymentOutcome.FAILED;
            case "reversed" -> PaymentOutcome.REFUNDED;
            default -> PaymentOutcome.PENDING;
        };
    }

    String sign(String data) {
        try {
            MessageDigest sha1 = MessageDigest.getInstance("SHA-1");
            byte[] digest = sha1.digest((config.privateKey() + data + config.privateKey()).getBytes(StandardCharsets.UTF_8));
            return Base64.getEncoder().encodeToString(digest);
        } catch (NoSuchAlgorithmException e) {
            throw new IllegalStateException(e);
        }
    }
}
