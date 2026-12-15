package ua.fulla.payments;

import java.io.IOException;
import java.net.URI;
import java.net.URLEncoder;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.nio.charset.StandardCharsets;
import java.time.Duration;
import java.util.LinkedHashMap;
import java.util.Locale;
import java.util.Map;
import java.util.UUID;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.stereotype.Component;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.json.JsonMapper;

/**
 * «Перевірити ключі» (ADR-0033): one LiqPay API {@code status} request for a random order ID,
 * signed with the brand's keys. LiqPay answers about the order (there is none) when the keys are
 * right, and with a signature / public key error when they are not. The only call FULLA makes to
 * LiqPay, and only when the brand presses the button. Logs the outcome, never the keys.
 */
@Component
class LiqPayKeyCheck {

    enum Result { VALID, INVALID, UNREACHABLE }

    private static final Logger log = LoggerFactory.getLogger(LiqPayKeyCheck.class);
    private static final JsonMapper JSON = JsonMapper.builder().build();

    private final HttpClient http = HttpClient.newBuilder().connectTimeout(Duration.ofSeconds(5)).build();
    private final String apiUrl;

    LiqPayKeyCheck(PaymentProperties properties) {
        this.apiUrl = properties.liqpay().apiUrl();
    }

    Result check(String publicKey, String privateKey) {
        Map<String, Object> params = new LinkedHashMap<>();
        params.put("version", 3);
        params.put("public_key", publicKey);
        params.put("action", "status");
        params.put("order_id", "fulla-key-check-" + UUID.randomUUID());
        String data = LiqPayProvider.encode(params);
        String form = "data=" + URLEncoder.encode(data, StandardCharsets.UTF_8)
            + "&signature=" + URLEncoder.encode(LiqPayProvider.sign(data, privateKey), StandardCharsets.UTF_8);
        HttpRequest request = HttpRequest.newBuilder(URI.create(apiUrl))
            .timeout(Duration.ofSeconds(10))
            .header("Content-Type", "application/x-www-form-urlencoded")
            .POST(HttpRequest.BodyPublishers.ofString(form))
            .build();
        try {
            HttpResponse<String> response = http.send(request, HttpResponse.BodyHandlers.ofString());
            if (response.statusCode() != 200) {
                log.warn("LiqPay key check: HTTP {}", response.statusCode());
                return Result.UNREACHABLE;
            }
            return interpret(JSON.readTree(response.body()));
        } catch (IOException | RuntimeException e) {
            log.warn("LiqPay key check failed: {}", e.toString());
            return Result.UNREACHABLE;
        } catch (InterruptedException e) {
            Thread.currentThread().interrupt();
            return Result.UNREACHABLE;
        }
    }

    /**
     * An error about the signature, the public key or access = wrong keys; anything else LiqPay
     * says (the order is not found, a status) means it accepted them.
     */
    static Result interpret(JsonNode body) {
        String code = (text(body, "err_code") + " " + text(body, "code")).toLowerCase(Locale.ROOT);
        if (code.contains("signature") || code.contains("public_key") || code.contains("private_key")
                || code.contains("access") || code.contains("public key")) {
            log.info("LiqPay key check: keys rejected ({})", code.strip());
            return Result.INVALID;
        }
        log.info("LiqPay key check: keys accepted");
        return Result.VALID;
    }

    private static String text(JsonNode body, String field) {
        JsonNode value = body.path(field);
        return value.isValueNode() ? value.asString() : "";
    }
}
