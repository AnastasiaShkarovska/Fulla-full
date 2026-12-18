package ua.fulla.payments;

import static io.zonky.test.db.AutoConfigureEmbeddedDatabase.DatabaseProvider.ZONKY;
import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.csrf;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;
import static ua.fulla.CheckoutTestSupport.asBrand;
import static ua.fulla.CheckoutTestSupport.asBuyer;
import static ua.fulla.CheckoutTestSupport.brand;
import static ua.fulla.CheckoutTestSupport.buyer;
import static ua.fulla.CheckoutTestSupport.publishedProduct;
import static ua.fulla.CheckoutTestSupport.stock;
import static ua.fulla.CheckoutTestSupport.variant;
import static ua.fulla.ReturnsTestSupport.order;

import com.jayway.jsonpath.JsonPath;
import com.sun.net.httpserver.HttpServer;
import io.zonky.test.db.AutoConfigureEmbeddedDatabase;
import java.io.IOException;
import java.io.OutputStream;
import java.net.InetSocketAddress;
import java.net.URLDecoder;
import java.nio.charset.StandardCharsets;
import java.util.Base64;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import java.util.concurrent.CopyOnWriteArrayList;
import java.util.concurrent.atomic.AtomicInteger;
import java.util.concurrent.atomic.AtomicReference;
import org.junit.jupiter.api.AfterAll;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.system.CapturedOutput;
import org.springframework.boot.test.system.OutputCaptureExtension;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.http.MediaType;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.test.context.DynamicPropertyRegistry;
import org.springframework.test.context.DynamicPropertySource;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.ResultActions;
import ua.fulla.ReturnsTestSupport.Bought;
import ua.fulla.ReturnsTestSupport.Delivered;

/**
 * The refund of a return through the brand's own LiqPay (ADR-0034), against a local stub of the
 * LiqPay API: «Річ отримано» sends {@code action=refund} for the paid payment and the lines'
 * amount, signed with that brand's private key; LiqPay's answer is stored; a refused or
 * unanswered call is REFUND_FAILED with «Спробувати ще»; LiqPay's own «reversed» callback
 * afterwards changes nothing else; and the private key never reaches the logs or the database
 * in clear.
 */
@SpringBootTest(properties = {
    "fulla.checkout.enabled=true",
    "fulla.payments.provider=liqpay",
    "fulla.returns.max-requests-per-minute=50",
})
@AutoConfigureMockMvc
@AutoConfigureEmbeddedDatabase(provider = ZONKY)
@ExtendWith(OutputCaptureExtension.class)
class LiqPayRefundTest {

    static final String PUBLIC = "sandbox_i30000003";
    static final String PRIVATE = "sandbox_refund_private_key_42";
    static final String OTHER_PRIVATE = "sandbox_someone_elses_key";

    /** The HTTP status and body the stub answers next. */
    static final AtomicInteger STUB_STATUS = new AtomicInteger(200);
    static final AtomicReference<String> STUB_ANSWER = new AtomicReference<>();
    /** Every form the stub received. */
    static final List<String> REQUESTS = new CopyOnWriteArrayList<>();
    static final HttpServer LIQPAY = startStub();

    static HttpServer startStub() {
        try {
            HttpServer server = HttpServer.create(new InetSocketAddress("127.0.0.1", 0), 0);
            server.createContext("/api/request", exchange -> {
                REQUESTS.add(new String(exchange.getRequestBody().readAllBytes(), StandardCharsets.UTF_8));
                byte[] body = STUB_ANSWER.get().getBytes(StandardCharsets.UTF_8);
                exchange.getResponseHeaders().add("Content-Type", "application/json");
                exchange.sendResponseHeaders(STUB_STATUS.get(), body.length);
                try (OutputStream out = exchange.getResponseBody()) {
                    out.write(body);
                }
            });
            server.start();
            return server;
        } catch (IOException e) {
            throw new IllegalStateException(e);
        }
    }

    @DynamicPropertySource
    static void liqpayApi(DynamicPropertyRegistry registry) {
        registry.add("fulla.payments.liqpay.api-url",
            () -> "http://127.0.0.1:" + LIQPAY.getAddress().getPort() + "/api/request");
    }

    @AfterAll
    static void stopStub() {
        LIQPAY.stop(0);
    }

    @Autowired
    MockMvc mvc;

    @Autowired
    JdbcClient jdbc;

    @Autowired
    KeyCipher cipher;

    UUID lileya;
    UUID sofia;
    UUID dress;
    UUID dressS;

    @BeforeEach
    void setUp() {
        lileya = brand(jdbc, "Lileya");
        jdbc.sql("""
                UPDATE brand_payment_settings SET public_key = :pub, private_key_encrypted = :priv, verified_at = now()
                WHERE brand_id = :brand
                """)
            .param("brand", lileya).param("pub", PUBLIC).param("priv", cipher.encrypt(PRIVATE)).update();
        sofia = buyer(jdbc);
        dress = publishedProduct(jdbc, lileya, "Сукня", 2400, null);
        dressS = variant(jdbc, dress, "S", 5);
        REQUESTS.clear();
        STUB_STATUS.set(200);
        STUB_ANSWER.set("{\"result\":\"ok\",\"status\":\"reversed\",\"payment_id\":123456,\"amount\":2400}");
    }

    @Test
    void theRefundIsSignedWithTheBrandsKeyAndLiqPaysAnswerIsKept(CapturedOutput output) throws Exception {
        Delivered order = paidOrder(2);
        UUID id = receivedReturn(order, 1);

        act(id, "receive").andExpect(status().isOk())
            .andExpect(jsonPath("$.status").value("REFUNDED"))
            .andExpect(jsonPath("$.refunds[0].result").value("SUCCESS"))
            .andExpect(jsonPath("$.refunds[0].amountUah").value(2400))
            .andExpect(jsonPath("$.refunds[0].response").value(org.hamcrest.Matchers.containsString("reversed")));

        assertThat(REQUESTS).hasSize(1);
        Map<String, String> form = form(REQUESTS.get(0));
        String data = form.get("data");
        assertThat(form.get("signature")).isEqualTo(LiqPayProvider.sign(data, PRIVATE))
            .isNotEqualTo(LiqPayProvider.sign(data, OTHER_PRIVATE));
        String json = new String(Base64.getDecoder().decode(data), StandardCharsets.UTF_8);
        assertThat(json).contains("\"action\":\"refund\"").contains("\"version\":3")
            .contains("\"public_key\":\"" + PUBLIC + "\"")
            .contains("\"order_id\":\"" + order.paymentId() + "\"")
            .contains("\"amount\":2400")
            .doesNotContain(PRIVATE);
        assertThat(jdbc.sql("SELECT refunded_uah FROM payments WHERE id = :id").param("id", order.paymentId())
            .query(Integer.class).single()).isEqualTo(2400);
        assertThat(jdbc.sql("SELECT response FROM return_refunds WHERE return_id = :id").param("id", id)
            .query(String.class).single()).contains("reversed").doesNotContain(PRIVATE);

        // The private key is in no log line and no stored text.
        assertThat(output.getAll()).doesNotContain(PRIVATE);
        assertThat(jdbc.sql("""
                SELECT count(*) FROM return_refunds WHERE response LIKE :key
                """).param("key", "%" + PRIVATE + "%").query(Integer.class).single()).isZero();
        assertThat(jdbc.sql("""
                SELECT count(*) FROM return_status_history WHERE note LIKE :key
                """).param("key", "%" + PRIVATE + "%").query(Integer.class).single()).isZero();
    }

    @Test
    void aRefusedRefundCanBeTriedAgain(CapturedOutput output) throws Exception {
        Delivered order = paidOrder(1);
        UUID id = receivedReturn(order, 1);
        STUB_ANSWER.set("{\"result\":\"error\",\"status\":\"error\",\"err_code\":\"err_amount\","
            + "\"err_description\":\"Insufficient funds\"}");

        act(id, "receive").andExpect(status().isOk())
            .andExpect(jsonPath("$.status").value("REFUND_FAILED"))
            .andExpect(jsonPath("$.refunds[0].result").value("FAILED"))
            .andExpect(jsonPath("$.refunds[0].response").value(org.hamcrest.Matchers.containsString("err_amount")));
        assertThat(jdbc.sql("SELECT refunded_uah FROM payments WHERE id = :id").param("id", order.paymentId())
            .query(Integer.class).single()).isZero();
        // The buyer sees the state, not LiqPay's answer.
        mvc.perform(get("/api/returns/" + id).with(asBuyer(sofia)))
            .andExpect(jsonPath("$.status").value("REFUND_FAILED"))
            .andExpect(jsonPath("$.refunds[0].response").doesNotExist());

        STUB_ANSWER.set("{\"result\":\"ok\",\"status\":\"reversed\"}");
        act(id, "retry-refund").andExpect(status().isOk())
            .andExpect(jsonPath("$.status").value("REFUNDED"))
            .andExpect(jsonPath("$.refunds.length()").value(2))
            .andExpect(jsonPath("$.refunds[1].result").value("SUCCESS"))
            .andExpect(jsonPath("$.history[*].to").value(org.hamcrest.Matchers.contains(
                "REQUESTED", "APPROVED", "SHIPPED_BACK", "RECEIVED", "REFUND_FAILED", "RECEIVED", "REFUNDED")));
        // Not again once refunded.
        act(id, "retry-refund").andExpect(status().isConflict());
        assertThat(REQUESTS).hasSize(2);
        assertThat(output.getAll()).doesNotContain(PRIVATE);
    }

    @Test
    void noAnswerFromLiqPayIsAFailedRefundToo() throws Exception {
        Delivered order = paidOrder(1);
        UUID id = receivedReturn(order, 1);
        STUB_STATUS.set(502);
        STUB_ANSWER.set("Bad gateway");
        act(id, "receive").andExpect(status().isOk())
            .andExpect(jsonPath("$.status").value("REFUND_FAILED"))
            .andExpect(jsonPath("$.refunds[0].result").value("UNKNOWN"));
    }

    @Test
    void liqPaysOwnReversedCallbackDoesNotUndoTheWholeOrder() throws Exception {
        Delivered order = paidOrder(2);
        UUID id = receivedReturn(order, 1);
        act(id, "receive").andExpect(jsonPath("$.status").value("REFUNDED"));
        int before = stock(jdbc, dressS);

        String data = Base64.getEncoder().encodeToString(("{\"order_id\":\"" + order.paymentId()
            + "\",\"status\":\"reversed\",\"payment_id\":\"tx-r1\",\"amount\":2400,\"currency\":\"UAH\"}")
            .getBytes(StandardCharsets.UTF_8));
        mvc.perform(post("/api/payments/liqpay/callback/" + order.brandOrderId())
                .contentType(MediaType.APPLICATION_FORM_URLENCODED)
                .param("data", data).param("signature", LiqPayProvider.sign(data, PRIVATE)))
            .andExpect(status().isOk());

        assertThat(jdbc.sql("SELECT status FROM payments WHERE id = :id").param("id", order.paymentId())
            .query(String.class).single()).isEqualTo("paid");
        assertThat(jdbc.sql("SELECT status || '/' || payment_status FROM brand_orders WHERE id = :id")
            .param("id", order.brandOrderId()).query(String.class).single()).isEqualTo("delivered/paid");
        assertThat(stock(jdbc, dressS)).isEqualTo(before);
    }

    @Test
    void theRefundNeverExceedsWhatIsLeftOfThePayment() throws Exception {
        // 2 × 2400 paid 4000 after discounts: each dress gives back 2000; both together 4000.
        Delivered order = order(jdbc, sofia, lileya, "card", "delivered", 1, 4000, "liqpay",
            new Bought(dress, dressS, "Сукня", "S", 2400, 2));
        UUID first = receivedReturn(order, 1);
        act(first, "receive").andExpect(jsonPath("$.refunds[0].amountUah").value(2000));
        UUID second = receivedReturn(order, 1);
        act(second, "receive").andExpect(jsonPath("$.refunds[0].amountUah").value(2000));
        assertThat(jdbc.sql("SELECT refunded_uah FROM payments WHERE id = :id").param("id", order.paymentId())
            .query(Integer.class).single()).isEqualTo(4000);
    }

    // ---------- helpers ----------

    private Delivered paidOrder(int quantity) {
        return order(jdbc, sofia, lileya, "card", "delivered", 1, null, "liqpay",
            new Bought(dress, dressS, "Сукня", "S", 2400, quantity));
    }

    /** A return of {@code quantity} dresses, approved and sent back: the next step is «Річ отримано». */
    private UUID receivedReturn(Delivered order, int quantity) throws Exception {
        String body = mvc.perform(post("/api/returns").with(asBuyer(sofia)).with(csrf())
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"brandOrderId\":\"" + order.brandOrderId() + "\",\"type\":\"RETURN\","
                    + "\"reason\":\"DISLIKED\",\"items\":[{\"orderItemId\":\"" + order.itemIds().get(0)
                    + "\",\"quantity\":" + quantity + "}]}"))
            .andExpect(status().isCreated()).andReturn().getResponse().getContentAsString();
        UUID id = UUID.fromString(JsonPath.read(body, "$.id"));
        act(id, "approve").andExpect(status().isOk());
        mvc.perform(post("/api/returns/" + id + "/ship-back").with(asBuyer(sofia)).with(csrf())
                .contentType(MediaType.APPLICATION_JSON).content("{\"ttn\":\"20450000123456\"}"))
            .andExpect(status().isOk());
        return id;
    }

    private ResultActions act(UUID id, String action) throws Exception {
        return mvc.perform(post("/api/cabinet/returns/" + id + "/" + action).with(asBrand(lileya)).with(csrf()));
    }

    private static Map<String, String> form(String body) {
        Map<String, String> form = new HashMap<>();
        for (String pair : body.split("&")) {
            int eq = pair.indexOf('=');
            form.put(URLDecoder.decode(pair.substring(0, eq), StandardCharsets.UTF_8),
                URLDecoder.decode(pair.substring(eq + 1), StandardCharsets.UTF_8));
        }
        return form;
    }
}
