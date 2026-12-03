package ua.fulla.payments;

import static io.zonky.test.db.AutoConfigureEmbeddedDatabase.DatabaseProvider.ZONKY;
import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.csrf;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;
import static ua.fulla.CheckoutTestSupport.asBuyer;
import static ua.fulla.CheckoutTestSupport.brand;
import static ua.fulla.CheckoutTestSupport.buyer;
import static ua.fulla.CheckoutTestSupport.publishedProduct;
import static ua.fulla.CheckoutTestSupport.variant;

import com.jayway.jsonpath.JsonPath;
import io.zonky.test.db.AutoConfigureEmbeddedDatabase;
import java.nio.charset.StandardCharsets;
import java.util.Base64;
import java.util.UUID;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.http.MediaType;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.ResultActions;

/**
 * The LiqPay callback (ADR-0029) with made-up sandbox keys: the checkout form is signed, a wrong
 * signature changes nothing, a repeated callback is processed once, and the 6th order in a minute
 * from one address is refused.
 */
@SpringBootTest(properties = {
    "fulla.checkout.enabled=true",
    "fulla.payments.provider=liqpay",
    "fulla.payments.liqpay.public-key=sandbox_test_public",
    "fulla.payments.liqpay.private-key=sandbox_test_private",
    "fulla.checkout.max-orders-per-minute=5",
})
@AutoConfigureMockMvc
@AutoConfigureEmbeddedDatabase(provider = ZONKY)
class LiqPayCallbackTest {

    @Autowired
    MockMvc mvc;

    @Autowired
    JdbcClient jdbc;

    @Autowired
    LiqPayProvider liqpay;

    UUID buyer;
    UUID variant;
    /** Each test its own address: the order limit (5 a minute) counts per IP for the whole context. */
    final String ip = "10.9." + (int) (Math.random() * 250) + "." + (int) (Math.random() * 250);

    @BeforeEach
    void catalogue() {
        variant = variant(jdbc, publishedProduct(jdbc, brand(jdbc, "Lileya"), "Сукня", 2400, null), "S", 10);
        buyer = buyer(jdbc);
    }

    @Test
    void theCheckoutFormIsSignedForTheSandbox() throws Exception {
        String body = placeCardOrder().andExpect(status().isCreated())
            .andExpect(jsonPath("$.payment.url").value("https://www.liqpay.ua/api/3/checkout"))
            .andExpect(jsonPath("$.payment.method").value("POST"))
            .andReturn().getResponse().getContentAsString();
        String data = JsonPath.read(body, "$.payment.fields.data");
        String signature = JsonPath.read(body, "$.payment.fields.signature");
        assertThat(signature).isEqualTo(liqpay.sign(data));
        String json = new String(Base64.getDecoder().decode(data), StandardCharsets.UTF_8);
        assertThat(json).contains("\"sandbox\":\"1\"").contains("\"currency\":\"UAH\"").contains("\"amount\":2400")
            .contains("/api/payments/liqpay/callback").doesNotContain("sandbox_test_private");
    }

    @Test
    void aCallbackWithAWrongSignatureIsRejected() throws Exception {
        String number = number(placeCardOrder());
        String data = callbackData(paymentIdOf(number), "success", "tx-1");

        callback(data, liqpay.sign(data + "x"))
            .andExpect(status().isBadRequest())
            .andExpect(jsonPath("$.error.code").value("PAYMENT_SIGNATURE_INVALID"));
        callback(data, "").andExpect(status().isBadRequest());
        assertThat(paymentStatus(number)).isEqualTo("PENDING");
        assertThat(events(number)).isZero();
    }

    @Test
    void aRepeatedCallbackIsProcessedOnce() throws Exception {
        String number = number(placeCardOrder());
        String data = callbackData(paymentIdOf(number), "sandbox", "tx-2");

        callback(data, liqpay.sign(data)).andExpect(status().isOk());
        callback(data, liqpay.sign(data)).andExpect(status().isOk());
        assertThat(paymentStatus(number)).isEqualTo("PAID");
        assertThat(events(number)).isEqualTo(1);
        assertThat(jdbc.sql("SELECT stock FROM product_variants WHERE id = :v").param("v", variant)
            .query(Integer.class).single()).isEqualTo(9);

        // a later failure report of the same payment can't undo it
        String failure = callbackData(paymentIdOf(number), "failure", "tx-2");
        callback(failure, liqpay.sign(failure)).andExpect(status().isOk());
        assertThat(paymentStatus(number)).isEqualTo("PAID");
    }

    @Test
    void aWrongAmountIsNotCountedAsPaid() throws Exception {
        String number = number(placeCardOrder());
        String data = Base64.getEncoder().encodeToString(("{\"order_id\":\"" + paymentIdOf(number)
            + "\",\"status\":\"success\",\"payment_id\":\"tx-3\",\"amount\":1,\"currency\":\"UAH\"}")
            .getBytes(StandardCharsets.UTF_8));
        callback(data, liqpay.sign(data)).andExpect(status().isOk());
        assertThat(paymentStatus(number)).isEqualTo("PENDING");
    }

    @Test
    void placingOrdersIsLimitedPerAddress() throws Exception {
        for (int i = 0; i < 5; i++) {
            placeCardOrder().andExpect(result ->
                assertThat(result.getResponse().getStatus()).isNotEqualTo(429));
        }
        placeCardOrder().andExpect(status().isTooManyRequests())
            .andExpect(jsonPath("$.error.code").value("TOO_MANY_REQUESTS"));
    }

    private ResultActions placeCardOrder() throws Exception {
        mvc.perform(post("/api/cart/items").with(asBuyer(buyer)).with(csrf()).contentType(MediaType.APPLICATION_JSON)
            .content("{\"variantId\":\"" + variant + "\",\"quantity\":1}"));
        return mvc.perform(post("/api/checkout/orders").with(asBuyer(buyer)).with(csrf())
            .with(request -> {
                request.setRemoteAddr(ip);
                return request;
            })
            .contentType(MediaType.APPLICATION_JSON)
            .content("""
                {"firstName":"Максим","lastName":"Коваль","phone":"+380501112233","email":"max@example.com",
                 "deliveryMethod":"NP_POSTOMAT","cityRef":"mock-lviv","cityName":"Львів",
                 "warehouseRef":"mock-lviv-p1","warehouseName":"Поштомат №5101",
                 "paymentMethod":"CARD","expectedTotalUah":2400,"acceptTerms":true}
                """));
    }

    private ResultActions callback(String data, String signature) throws Exception {
        // server to server: no session, no CSRF token
        return mvc.perform(post("/api/payments/liqpay/callback")
            .contentType(MediaType.APPLICATION_FORM_URLENCODED)
            .param("data", data).param("signature", signature));
    }

    private static String callbackData(UUID paymentId, String status, String txId) {
        String json = "{\"order_id\":\"" + paymentId + "\",\"status\":\"" + status + "\",\"payment_id\":\"" + txId
            + "\",\"amount\":2400.00,\"currency\":\"UAH\"}";
        return Base64.getEncoder().encodeToString(json.getBytes(StandardCharsets.UTF_8));
    }

    private int events(String number) {
        return jdbc.sql("SELECT count(*) FROM payment_events WHERE payment_id = :p").param("p", paymentIdOf(number))
            .query(Integer.class).single();
    }

    private UUID paymentIdOf(String number) {
        return jdbc.sql("SELECT p.id FROM payments p JOIN orders o ON o.id = p.order_id WHERE o.number = :n")
            .param("n", number).query(UUID.class).single();
    }

    private String paymentStatus(String number) throws Exception {
        return JsonPath.read(mvc.perform(get("/api/me/orders/{n}", number).with(asBuyer(buyer)))
            .andReturn().getResponse().getContentAsString(), "$.paymentStatus");
    }

    private static String number(ResultActions placed) throws Exception {
        return JsonPath.read(placed.andReturn().getResponse().getContentAsString(), "$.orderNumber");
    }
}
