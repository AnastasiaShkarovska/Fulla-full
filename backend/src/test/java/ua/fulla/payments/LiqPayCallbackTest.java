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
import static ua.fulla.CheckoutTestSupport.brandWithoutPayments;
import static ua.fulla.CheckoutTestSupport.buyer;
import static ua.fulla.CheckoutTestSupport.publishedProduct;
import static ua.fulla.CheckoutTestSupport.stock;
import static ua.fulla.CheckoutTestSupport.variant;

import com.jayway.jsonpath.JsonPath;
import io.zonky.test.db.AutoConfigureEmbeddedDatabase;
import java.nio.charset.StandardCharsets;
import java.util.Base64;
import java.util.List;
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
 * Payments into each brand's own LiqPay (ADR-0033) with made-up sandbox keys: the checkout form
 * is signed with the brand's key, a callback is checked with the key of the brand its URL names
 * (another brand's key, another brand's payment or a wrong amount change nothing), a repeated
 * callback is processed once, a refund gives the stock back, a brand without keys takes no
 * cards, and the 6th order in a minute from one address is refused.
 */
@SpringBootTest(properties = {
    "fulla.checkout.enabled=true",
    "fulla.payments.provider=liqpay",
    "fulla.checkout.max-orders-per-minute=5",
})
@AutoConfigureMockMvc
@AutoConfigureEmbeddedDatabase(provider = ZONKY)
class LiqPayCallbackTest {

    static final String LILEYA_PUBLIC = "sandbox_i10000001";
    static final String LILEYA_PRIVATE = "sandbox_lileya_private_key";
    static final String BEVZA_PUBLIC = "sandbox_i20000002";
    static final String BEVZA_PRIVATE = "sandbox_bevza_private_key";

    @Autowired
    MockMvc mvc;

    @Autowired
    JdbcClient jdbc;

    @Autowired
    KeyCipher cipher;

    UUID buyer;
    UUID lileya;
    UUID bevza;
    UUID dress;
    UUID coat;
    /** Each test its own address: the order limit (5 a minute) counts per IP for the whole context. */
    final String ip = "10.9." + (int) (Math.random() * 250) + "." + (int) (Math.random() * 250);

    @BeforeEach
    void catalogue() {
        lileya = brand(jdbc, "Lileya");
        bevza = brand(jdbc, "Bevza");
        verifiedKeys(lileya, LILEYA_PUBLIC, LILEYA_PRIVATE);
        verifiedKeys(bevza, BEVZA_PUBLIC, BEVZA_PRIVATE);
        dress = variant(jdbc, publishedProduct(jdbc, lileya, "Сукня", 2400, null), "S", 10);
        coat = variant(jdbc, publishedProduct(jdbc, bevza, "Пальто", 7000, null), "M", 3);
        buyer = buyer(jdbc);
    }

    @Test
    void theCheckoutFormIsSignedWithTheBrandsKey() throws Exception {
        String body = placeCardOrder(dress).andExpect(status().isCreated())
            .andExpect(jsonPath("$.payment.url").value("https://www.liqpay.ua/api/3/checkout"))
            .andExpect(jsonPath("$.payment.method").value("POST"))
            .andExpect(jsonPath("$.brandPayments.length()").value(1))
            .andExpect(jsonPath("$.brandPayments[0].brandName").value("Lileya"))
            .andExpect(jsonPath("$.brandPayments[0].amountUah").value(2400))
            .andReturn().getResponse().getContentAsString();
        String data = JsonPath.read(body, "$.payment.fields.data");
        String signature = JsonPath.read(body, "$.payment.fields.signature");
        assertThat(signature).isEqualTo(LiqPayProvider.sign(data, LILEYA_PRIVATE));
        String json = new String(Base64.getDecoder().decode(data), StandardCharsets.UTF_8);
        String brandOrder = JsonPath.read(body, "$.brandPayments[0].brandOrderId");
        assertThat(json).contains("\"public_key\":\"" + LILEYA_PUBLIC + "\"").contains("\"sandbox\":\"1\"")
            .contains("\"currency\":\"UAH\"").contains("\"amount\":2400")
            .contains("/api/payments/liqpay/callback/" + brandOrder)
            .doesNotContain(LILEYA_PRIVATE);
    }

    @Test
    void aCallbackSignedWithAnotherBrandsKeyIsRejected() throws Exception {
        String number = number(placeCardOrder(dress));
        UUID brandOrder = brandOrderOf(number, lileya);
        String data = callbackData(paymentIdOf(brandOrder), "success", "tx-1", 2400);

        callback(brandOrder, data, LiqPayProvider.sign(data, BEVZA_PRIVATE))
            .andExpect(status().isBadRequest())
            .andExpect(jsonPath("$.error.code").value("PAYMENT_SIGNATURE_INVALID"));
        callback(brandOrder, data, LiqPayProvider.sign(data + "x", LILEYA_PRIVATE)).andExpect(status().isBadRequest());
        callback(brandOrder, data, "").andExpect(status().isBadRequest());
        assertThat(brandPaymentStatus(number, "Lileya")).isEqualTo("PENDING");
        assertThat(events(brandOrder)).isZero();
    }

    @Test
    void aBrandCantConfirmAnotherBrandsPayment() throws Exception {
        String number = number(placeCardOrder(dress, coat));
        UUID lileyaPart = brandOrderOf(number, lileya);
        UUID bevzaPart = brandOrderOf(number, bevza);
        startPayment(number, lileyaPart);
        // Bevza's own key and URL, but about Lileya's payment
        String data = callbackData(paymentIdOf(lileyaPart), "success", "tx-x", 2400);
        callback(bevzaPart, data, LiqPayProvider.sign(data, BEVZA_PRIVATE))
            .andExpect(status().isBadRequest())
            .andExpect(jsonPath("$.error.code").value("PAYMENT_SIGNATURE_INVALID"));
        assertThat(brandPaymentStatus(number, "Lileya")).isEqualTo("PENDING");
    }

    @Test
    void aRepeatedCallbackIsProcessedOnce() throws Exception {
        String number = number(placeCardOrder(dress));
        UUID brandOrder = brandOrderOf(number, lileya);
        String data = callbackData(paymentIdOf(brandOrder), "sandbox", "tx-2", 2400);

        callback(brandOrder, data, LiqPayProvider.sign(data, LILEYA_PRIVATE)).andExpect(status().isOk());
        callback(brandOrder, data, LiqPayProvider.sign(data, LILEYA_PRIVATE)).andExpect(status().isOk());
        assertThat(brandPaymentStatus(number, "Lileya")).isEqualTo("PAID");
        assertThat(orderPaymentStatus(number)).isEqualTo("PAID");
        assertThat(events(brandOrder)).isEqualTo(1);
        assertThat(stock(jdbc, dress)).isEqualTo(9);

        // a later failure report of the same payment can't undo it
        String failure = callbackData(paymentIdOf(brandOrder), "failure", "tx-2", 2400);
        callback(brandOrder, failure, LiqPayProvider.sign(failure, LILEYA_PRIVATE)).andExpect(status().isOk());
        assertThat(brandPaymentStatus(number, "Lileya")).isEqualTo("PAID");
    }

    @Test
    void aWrongAmountIsNotCountedAsPaid() throws Exception {
        String number = number(placeCardOrder(dress));
        UUID brandOrder = brandOrderOf(number, lileya);
        String data = callbackData(paymentIdOf(brandOrder), "success", "tx-3", 1);
        callback(brandOrder, data, LiqPayProvider.sign(data, LILEYA_PRIVATE)).andExpect(status().isOk());
        assertThat(brandPaymentStatus(number, "Lileya")).isEqualTo("PENDING");
    }

    @Test
    void twoBrandsArePaidOneAfterTheOther() throws Exception {
        String placed = placeCardOrder(dress, coat).andExpect(status().isCreated())
            .andExpect(jsonPath("$.brandPayments.length()").value(2))
            .andExpect(jsonPath("$.brandPayments[0].brandName").value("Bevza"))
            .andExpect(jsonPath("$.brandPayments[1].brandName").value("Lileya"))
            .andReturn().getResponse().getContentAsString();
        String number = JsonPath.read(placed, "$.orderNumber");
        // the first redirect is Bevza's, signed with Bevza's key
        String firstData = JsonPath.read(placed, "$.payment.fields.data");
        assertThat((String) JsonPath.read(placed, "$.payment.fields.signature"))
            .isEqualTo(LiqPayProvider.sign(firstData, BEVZA_PRIVATE));
        UUID bevzaPart = brandOrderOf(number, bevza);
        UUID lileyaPart = brandOrderOf(number, lileya);

        pay(bevzaPart, 7000, BEVZA_PRIVATE, "tx-b");
        assertThat(brandPaymentStatus(number, "Bevza")).isEqualTo("PAID");
        assertThat(brandPaymentStatus(number, "Lileya")).isEqualTo("PENDING");
        assertThat(orderPaymentStatus(number)).isEqualTo("PENDING");

        // «Оплата 2 з 2»: the next unpaid part, signed with Lileya's key
        String next = mvc.perform(post("/api/checkout/orders/{n}/pay", number).with(asBuyer(buyer)).with(csrf())
                .with(fromIp()))
            .andExpect(status().isOk()).andReturn().getResponse().getContentAsString();
        String data = JsonPath.read(next, "$.fields.data");
        assertThat((String) JsonPath.read(next, "$.fields.signature")).isEqualTo(LiqPayProvider.sign(data, LILEYA_PRIVATE));
        assertThat(new String(Base64.getDecoder().decode(data), StandardCharsets.UTF_8))
            .contains("(оплата 2 з 2)").contains("/callback/" + lileyaPart);

        pay(lileyaPart, 2400, LILEYA_PRIVATE, "tx-l");
        assertThat(orderPaymentStatus(number)).isEqualTo("PAID");
        // nothing left to pay
        mvc.perform(post("/api/checkout/orders/{n}/pay", number).with(asBuyer(buyer)).with(csrf()).with(fromIp()))
            .andExpect(status().isConflict())
            .andExpect(jsonPath("$.error.code").value("INVALID_STATE"));
    }

    @Test
    void aRefundInTheBrandsCabinetGivesTheStockBack() throws Exception {
        String number = number(placeCardOrder(dress));
        UUID brandOrder = brandOrderOf(number, lileya);
        pay(brandOrder, 2400, LILEYA_PRIVATE, "tx-r");
        assertThat(stock(jdbc, dress)).isEqualTo(9);

        String reversed = callbackData(paymentIdOf(brandOrder), "reversed", "tx-r", 2400);
        callback(brandOrder, reversed, LiqPayProvider.sign(reversed, LILEYA_PRIVATE)).andExpect(status().isOk());
        assertThat(brandPaymentStatus(number, "Lileya")).isEqualTo("REFUNDED");
        assertThat(stock(jdbc, dress)).isEqualTo(10);
        mvc.perform(get("/api/me/orders/{n}", number).with(asBuyer(buyer)))
            .andExpect(jsonPath("$.paymentStatus").value("REFUNDED"))
            .andExpect(jsonPath("$.brandOrders[0].status").value("CANCELLED"));
    }

    @Test
    void aBrandWithoutVerifiedKeysTakesNoCards() throws Exception {
        UUID noKeys = brand(jdbc, "Gunia"); // COD only
        UUID shirt = variant(jdbc, publishedProduct(jdbc, noKeys, "Сорочка", 1500, null), "M", 5);
        UUID nothing = brandWithoutPayments(jdbc, "Ksenia");
        UUID skirtProduct = publishedProduct(jdbc, nothing, "Спідниця", 1800, null);
        UUID skirt = variant(jdbc, skirtProduct, "S", 5);

        mvc.perform(get("/api/products/{id}/variants", skirtProduct))
            .andExpect(jsonPath("$.purchasable").value(true))
            .andExpect(jsonPath("$.paymentReady").value(false));
        mvc.perform(post("/api/cart/items").with(asBuyer(buyer)).with(csrf()).contentType(MediaType.APPLICATION_JSON)
                .content("{\"variantId\":\"" + skirt + "\",\"quantity\":1}"))
            .andExpect(status().isConflict())
            .andExpect(jsonPath("$.error.code").value("PAYMENT_NOT_CONFIGURED"));

        addToCart(shirt);
        mvc.perform(post("/api/checkout/quote").with(asBuyer(buyer)).with(csrf())
                .contentType(MediaType.APPLICATION_JSON).content("{}"))
            .andExpect(jsonPath("$.paymentMethods.length()").value(1))
            .andExpect(jsonPath("$.paymentMethods[0]").value("COD"));
        order(1500, "CARD")
            .andExpect(status().isConflict())
            .andExpect(jsonPath("$.error.code").value("PAYMENT_METHOD_UNAVAILABLE"))
            .andExpect(jsonPath("$.error.fields.paymentMethod").value("PAYMENT_METHOD_UNAVAILABLE"));
        assertThat(stock(jdbc, shirt)).isEqualTo(5);
        order(1500, "COD").andExpect(status().isCreated());
    }

    @Test
    void placingOrdersIsLimitedPerAddress() throws Exception {
        for (int i = 0; i < 5; i++) {
            placeCardOrder(dress).andExpect(result ->
                assertThat(result.getResponse().getStatus()).isNotEqualTo(429));
        }
        placeCardOrder(dress).andExpect(status().isTooManyRequests())
            .andExpect(jsonPath("$.error.code").value("TOO_MANY_REQUESTS"));
    }

    private void verifiedKeys(UUID brandId, String publicKey, String privateKey) {
        jdbc.sql("""
                UPDATE brand_payment_settings SET public_key = :pub, private_key_encrypted = :priv,
                    verified_at = now()
                WHERE brand_id = :brand
                """)
            .param("brand", brandId).param("pub", publicKey).param("priv", cipher.encrypt(privateKey)).update();
    }

    private void addToCart(UUID variantId) throws Exception {
        mvc.perform(post("/api/cart/items").with(asBuyer(buyer)).with(csrf()).contentType(MediaType.APPLICATION_JSON)
            .content("{\"variantId\":\"" + variantId + "\",\"quantity\":1}")).andExpect(status().isOk());
    }

    private ResultActions placeCardOrder(UUID... variants) throws Exception {
        int total = 0;
        for (UUID v : variants) {
            addToCart(v);
            total += v.equals(dress) ? 2400 : 7000;
        }
        return order(total, "CARD");
    }

    private ResultActions order(int total, String method) throws Exception {
        return mvc.perform(post("/api/checkout/orders").with(asBuyer(buyer)).with(csrf()).with(fromIp())
            .contentType(MediaType.APPLICATION_JSON)
            .content("""
                {"firstName":"Максим","lastName":"Коваль","phone":"+380501112233","email":"max@example.com",
                 "deliveryMethod":"NP_POSTOMAT","cityRef":"mock-lviv","cityName":"Львів",
                 "warehouseRef":"mock-lviv-p1","warehouseName":"Поштомат №5101",
                 "paymentMethod":"%s","expectedTotalUah":%d,"acceptTerms":true}
                """.formatted(method, total)));
    }

    private org.springframework.test.web.servlet.request.RequestPostProcessor fromIp() {
        return request -> {
            request.setRemoteAddr(ip);
            return request;
        };
    }

    private void startPayment(String number, UUID brandOrder) throws Exception {
        mvc.perform(post("/api/checkout/orders/{n}/pay", number).with(asBuyer(buyer)).with(csrf()).with(fromIp())
                .contentType(MediaType.APPLICATION_JSON).content("{\"brandOrderId\":\"" + brandOrder + "\"}"))
            .andExpect(status().isOk());
    }

    private void pay(UUID brandOrder, int amount, String privateKey, String tx) throws Exception {
        String data = callbackData(paymentIdOf(brandOrder), "sandbox", tx, amount);
        callback(brandOrder, data, LiqPayProvider.sign(data, privateKey)).andExpect(status().isOk());
    }

    private ResultActions callback(UUID brandOrder, String data, String signature) throws Exception {
        // server to server: no session, no CSRF token
        return mvc.perform(post("/api/payments/liqpay/callback/{bo}", brandOrder)
            .contentType(MediaType.APPLICATION_FORM_URLENCODED)
            .param("data", data).param("signature", signature));
    }

    private static String callbackData(UUID paymentId, String status, String txId, int amount) {
        String json = "{\"order_id\":\"" + paymentId + "\",\"status\":\"" + status + "\",\"payment_id\":\"" + txId
            + "\",\"amount\":" + amount + ".00,\"currency\":\"UAH\"}";
        return Base64.getEncoder().encodeToString(json.getBytes(StandardCharsets.UTF_8));
    }

    private int events(UUID brandOrder) {
        return jdbc.sql("SELECT count(*) FROM payment_events e JOIN payments p ON p.id = e.payment_id"
                + " WHERE p.brand_order_id = :bo")
            .param("bo", brandOrder).query(Integer.class).single();
    }

    private UUID brandOrderOf(String number, UUID brandId) {
        return jdbc.sql("SELECT bo.id FROM brand_orders bo JOIN orders o ON o.id = bo.order_id"
                + " WHERE o.number = :n AND bo.brand_id = :b")
            .param("n", number).param("b", brandId).query(UUID.class).single();
    }

    /** The newest payment of the brand order. */
    private UUID paymentIdOf(UUID brandOrder) {
        List<UUID> ids = jdbc.sql("SELECT id FROM payments WHERE brand_order_id = :bo ORDER BY created_at DESC")
            .param("bo", brandOrder).query(UUID.class).list();
        return ids.get(0);
    }

    private String orderPaymentStatus(String number) throws Exception {
        return JsonPath.read(mvc.perform(get("/api/me/orders/{n}", number).with(asBuyer(buyer)))
            .andReturn().getResponse().getContentAsString(), "$.paymentStatus");
    }

    private String brandPaymentStatus(String number, String brandName) throws Exception {
        List<String> found = JsonPath.read(mvc.perform(get("/api/me/orders/{n}", number).with(asBuyer(buyer)))
                .andReturn().getResponse().getContentAsString(),
            "$.brandOrders[?(@.brandName == '" + brandName + "')].paymentStatus");
        return found.get(0);
    }

    private static String number(ResultActions placed) throws Exception {
        return JsonPath.read(placed.andReturn().getResponse().getContentAsString(), "$.orderNumber");
    }
}
