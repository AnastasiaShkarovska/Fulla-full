package ua.fulla.payments;

import java.math.BigDecimal;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.util.Base64;
import java.util.LinkedHashMap;
import java.util.Map;
import java.util.UUID;
import org.springframework.stereotype.Component;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.json.JsonMapper;

/**
 * LiqPay Checkout API v3 with the keys of the brand whose part is paid (ADR-0029, ADR-0033): the
 * buyer's browser POSTs {@code data} + {@code signature} to the LiqPay page; LiqPay POSTs the same
 * pair to {@code server_url} (our callback with the brand order's ID). {@code data} =
 * base64(JSON), {@code signature} = base64(sha1(private_key + data + private_key)), compared in
 * constant time. {@code sandbox=1} while the brand's «Тестовий режим» is on.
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
    public PaymentRedirect start(PaymentStart payment, MerchantKeys keys) {
        Map<String, Object> params = new LinkedHashMap<>();
        params.put("version", 3);
        params.put("public_key", keys.publicKey());
        params.put("action", "pay");
        params.put("amount", payment.amountUah());
        params.put("currency", "UAH");
        params.put("description", payment.description());
        params.put("order_id", payment.paymentId().toString());
        params.put("result_url", payment.resultUrl());
        params.put("server_url", payment.serverUrl());
        params.put("language", "uk");
        if (keys.sandbox()) {
            params.put("sandbox", "1");
        }
        String data = encode(params);
        return new PaymentRedirect(config.checkoutUrl(), "POST",
            Map.of("data", data, "signature", sign(data, keys.privateKey())));
    }

    @Override
    public Callback verify(Map<String, String> params, MerchantKeys keys) {
        String data = params.get("data");
        String signature = params.get("signature");
        if (keys == null || data == null || data.isEmpty() || signature == null
                || !MessageDigest.isEqual(sign(data, keys.privateKey()).getBytes(StandardCharsets.US_ASCII),
                    signature.getBytes(StandardCharsets.US_ASCII))) {
            throw new InvalidSignatureException("LiqPay signature does not match the brand's key");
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
        return new Callback(paymentId, key, outcome(status, keys.sandbox()), status, amount, providerId);
    }

    private static PaymentOutcome outcome(String status, boolean sandbox) {
        return switch (status) {
            case "success" -> PaymentOutcome.PAID;
            // A test payment counts only while the brand works in the sandbox.
            case "sandbox" -> sandbox ? PaymentOutcome.PAID : PaymentOutcome.PENDING;
            case "failure", "error" -> PaymentOutcome.FAILED;
            // The brand refunded the payment in its own LiqPay cabinet (ADR-0033).
            case "reversed", "refunded" -> PaymentOutcome.REFUNDED;
            default -> PaymentOutcome.PENDING;
        };
    }

    /** base64 of the JSON of the request parameters. */
    static String encode(Map<String, Object> params) {
        return Base64.getEncoder().encodeToString(JSON.writeValueAsString(params).getBytes(StandardCharsets.UTF_8));
    }

    static String sign(String data, String privateKey) {
        try {
            MessageDigest sha1 = MessageDigest.getInstance("SHA-1");
            byte[] digest = sha1.digest((privateKey + data + privateKey).getBytes(StandardCharsets.UTF_8));
            return Base64.getEncoder().encodeToString(digest);
        } catch (NoSuchAlgorithmException e) {
            throw new IllegalStateException(e);
        }
    }
}
