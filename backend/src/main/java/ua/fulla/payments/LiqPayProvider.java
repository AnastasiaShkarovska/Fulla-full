package ua.fulla.payments;

import java.io.IOException;
import java.math.BigDecimal;
import java.net.URI;
import java.net.URLEncoder;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.time.Duration;
import java.util.Base64;
import java.util.Set;
import java.util.LinkedHashMap;
import java.util.Map;
import java.util.UUID;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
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
    private static final Logger log = LoggerFactory.getLogger(LiqPayProvider.class);
    /** LiqPay's statuses of a refund that went through. */
    private static final Set<String> REFUNDED = Set.of("reversed", "success", "sandbox");
    private static final int MAX_RESPONSE = 4000;

    private final PaymentProperties.LiqPay config;
    private final HttpClient http = HttpClient.newBuilder().connectTimeout(Duration.ofSeconds(5)).build();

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

    /**
     * LiqPay API {@code action=refund} for {@code amount} of the payment {@code order_id}
     * (ADR-0034), signed with the brand's private key. The request is never logged or stored (it
     * carries the signature); LiqPay's answer is returned as it came, cut to 4000 characters.
     */
    @Override
    public RefundResult refund(RefundRequest refund, MerchantKeys keys) {
        Map<String, Object> params = new LinkedHashMap<>();
        params.put("version", 3);
        params.put("public_key", keys.publicKey());
        params.put("action", "refund");
        params.put("order_id", refund.paymentId().toString());
        params.put("amount", refund.amountUah());
        String data = encode(params);
        String form = "data=" + URLEncoder.encode(data, StandardCharsets.UTF_8)
            + "&signature=" + URLEncoder.encode(sign(data, keys.privateKey()), StandardCharsets.UTF_8);
        HttpRequest request = HttpRequest.newBuilder(URI.create(config.apiUrl()))
            .timeout(Duration.ofSeconds(20))
            .header("Content-Type", "application/x-www-form-urlencoded")
            .POST(HttpRequest.BodyPublishers.ofString(form))
            .build();
        String body;
        try {
            HttpResponse<String> response = http.send(request, HttpResponse.BodyHandlers.ofString());
            body = response.body() == null ? "" : response.body();
            if (response.statusCode() != 200) {
                log.warn("LiqPay refund of payment {}: HTTP {}", refund.paymentId(), response.statusCode());
                return new RefundResult(RefundOutcome.UNKNOWN, cut(body));
            }
        } catch (IOException | RuntimeException e) {
            log.warn("LiqPay refund of payment {}: no answer ({})", refund.paymentId(), e.getClass().getSimpleName());
            return new RefundResult(RefundOutcome.UNKNOWN, null);
        } catch (InterruptedException e) {
            Thread.currentThread().interrupt();
            return new RefundResult(RefundOutcome.UNKNOWN, null);
        }
        RefundOutcome outcome = refundOutcome(body);
        log.info("LiqPay refund of payment {} ({} UAH): {}", refund.paymentId(), refund.amountUah(), outcome);
        return new RefundResult(outcome, cut(body));
    }

    /** {@code result=ok} with a refunded status = SUCCESS; an error answer = FAILED; anything else UNKNOWN. */
    static RefundOutcome refundOutcome(String body) {
        JsonNode json;
        try {
            json = JSON.readTree(body);
        } catch (RuntimeException e) {
            return RefundOutcome.UNKNOWN;
        }
        String result = text(json, "result");
        String status = text(json, "status");
        if ("ok".equals(result) && REFUNDED.contains(status)) {
            return RefundOutcome.SUCCESS;
        }
        if ("error".equals(result) || "error".equals(status) || "failure".equals(status)) {
            return RefundOutcome.FAILED;
        }
        return RefundOutcome.UNKNOWN;
    }

    private static String text(JsonNode json, String field) {
        JsonNode value = json.path(field);
        return value.isValueNode() ? value.asString() : "";
    }

    private static String cut(String body) {
        return body.length() > MAX_RESPONSE ? body.substring(0, MAX_RESPONSE) : body;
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
