package ua.fulla.payments;

import static io.zonky.test.db.AutoConfigureEmbeddedDatabase.DatabaseProvider.ZONKY;
import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.csrf;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;
import static ua.fulla.CheckoutTestSupport.asBrand;
import static ua.fulla.CheckoutTestSupport.asBuyer;
import static ua.fulla.CheckoutTestSupport.brandWithoutPayments;
import static ua.fulla.CheckoutTestSupport.buyer;
import static ua.fulla.CheckoutTestSupport.publishedProduct;
import static ua.fulla.CheckoutTestSupport.variant;

import com.sun.net.httpserver.HttpServer;
import io.zonky.test.db.AutoConfigureEmbeddedDatabase;
import java.io.IOException;
import java.io.OutputStream;
import java.net.InetSocketAddress;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.Base64;
import java.util.UUID;
import java.util.concurrent.atomic.AtomicReference;
import org.junit.jupiter.api.AfterAll;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.http.MediaType;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.mock.env.MockEnvironment;
import org.springframework.test.context.DynamicPropertyRegistry;
import org.springframework.test.context.DynamicPropertySource;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.ResultActions;

/**
 * «Оплата» of the brand cabinet (ADR-0033): the private key is stored only encrypted and comes
 * back only as a mask; «Перевірити ключі» asks LiqPay (here a local stub of its API); new keys
 * need a new check; a brand's cards are sold by card only after the check.
 */
@SpringBootTest(properties = {
    "fulla.checkout.enabled=true",
    "fulla.payments.provider=liqpay",
})
@AutoConfigureMockMvc
@AutoConfigureEmbeddedDatabase(provider = ZONKY)
class BrandPaymentSettingsTest {

    /** What the stub of the LiqPay API answers next. */
    static final AtomicReference<String> LIQPAY_ANSWER = new AtomicReference<>();
    /** The last request body the stub received. */
    static final AtomicReference<String> LIQPAY_REQUEST = new AtomicReference<>();
    static final HttpServer LIQPAY = startStub();

    static HttpServer startStub() {
        try {
            HttpServer server = HttpServer.create(new InetSocketAddress("127.0.0.1", 0), 0);
            server.createContext("/api/request", exchange -> {
                LIQPAY_REQUEST.set(new String(exchange.getRequestBody().readAllBytes(), StandardCharsets.UTF_8));
                byte[] body = LIQPAY_ANSWER.get().getBytes(StandardCharsets.UTF_8);
                exchange.getResponseHeaders().add("Content-Type", "application/json");
                exchange.sendResponseHeaders(200, body.length);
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

    UUID brand;

    @BeforeEach
    void setUp() {
        brand = brandWithoutPayments(jdbc, "Lileya");
        LIQPAY_ANSWER.set("{\"result\":\"error\",\"status\":\"error\",\"err_code\":\"payment_not_found\"}");
    }

    // ---------- the cipher ----------

    @Test
    void theCipherRoundTripsWithAFreshIvAndRefusesATamperedValue() {
        KeyCipher one = new KeyCipher(new byte[32]);
        String a = one.encrypt("sandbox_secret_v9fw");
        String b = one.encrypt("sandbox_secret_v9fw");
        assertThat(a).startsWith("v1:").isNotEqualTo(b).doesNotContain("sandbox_secret");
        assertThat(one.decrypt(a)).isEqualTo("sandbox_secret_v9fw");

        byte[] raw = Base64.getDecoder().decode(a.substring(3));
        raw[raw.length - 1] ^= 1;
        String tampered = "v1:" + Base64.getEncoder().encodeToString(raw);
        assertThatThrownBy(() -> one.decrypt(tampered)).isInstanceOf(IllegalStateException.class);

        byte[] otherKey = new byte[32];
        otherKey[0] = 1;
        assertThatThrownBy(() -> new KeyCipher(otherKey).decrypt(a)).isInstanceOf(IllegalStateException.class);
    }

    @Test
    void prodRefusesToStartWithoutTheKeyAndDevKeepsOneOnDisk(@TempDir Path dir) {
        MockEnvironment prod = new MockEnvironment();
        prod.setActiveProfiles("prod");
        assertThatThrownBy(() -> new KeyCipher("", dir.resolve("k").toString(), prod))
            .isInstanceOf(IllegalStateException.class).hasMessageContaining("FULLA_SECRETS_KEY");

        MockEnvironment dev = new MockEnvironment();
        dev.setActiveProfiles("dev");
        Path file = dir.resolve(".data/secrets.key");
        String sealed = new KeyCipher("", file.toString(), dev).encrypt("x-secret-1");
        assertThat(Files.exists(file)).isTrue();
        // the next start reads the same key
        assertThat(new KeyCipher("", file.toString(), dev).decrypt(sealed)).isEqualTo("x-secret-1");

        String env = Base64.getEncoder().encodeToString(new byte[32]);
        assertThat(new KeyCipher(env, file.toString(), prod).decrypt(new KeyCipher(new byte[32]).encrypt("y")))
            .isEqualTo("y");
    }

    // ---------- the endpoints ----------

    @Test
    void theSettingsStartEmpty() throws Exception {
        mvc.perform(get("/api/brand/payment-settings").with(asBrand(brand)))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.status").value("NOT_CONFIGURED"))
            .andExpect(jsonPath("$.sandbox").value(true))
            .andExpect(jsonPath("$.codEnabled").value(false))
            .andExpect(jsonPath("$.cardPayments").value(false));
    }

    @Test
    void thePrivateKeyIsStoredEncryptedAndShownOnlyAsAMask() throws Exception {
        String body = save("sandbox_i12345678", "sandbox_PrivateKey_v9fw", true, true)
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.publicKey").value("sandbox_i12345678"))
            .andExpect(jsonPath("$.privateKeyMask").value("••••v9fw"))
            .andExpect(jsonPath("$.status").value("NOT_VERIFIED"))
            .andExpect(jsonPath("$.codEnabled").value(true))
            .andReturn().getResponse().getContentAsString(StandardCharsets.UTF_8);
        assertThat(body).doesNotContain("PrivateKey").doesNotContain("privateKeyEncrypted");
        mvc.perform(get("/api/brand/payment-settings").with(asBrand(brand)))
            .andExpect(jsonPath("$.privateKey").doesNotExist())
            .andExpect(result -> assertThat(result.getResponse().getContentAsString()).doesNotContain("PrivateKey"));

        String stored = jdbc.sql("SELECT private_key_encrypted FROM brand_payment_settings WHERE brand_id = :b")
            .param("b", brand).query(String.class).single();
        assertThat(stored).startsWith("v1:").doesNotContain("PrivateKey");
        assertThat(cipher.decrypt(stored)).isEqualTo("sandbox_PrivateKey_v9fw");
    }

    @Test
    void verifiedKeysLetTheBrandSellByCard() throws Exception {
        UUID product = publishedProduct(jdbc, brand, "Сукня", 2400, null);
        variant(jdbc, product, "S", 3);
        save("sandbox_i12345678", "sandbox_private_0001", true, false);
        mvc.perform(get("/api/products/{id}/variants", product)).andExpect(jsonPath("$.paymentReady").value(false));

        verify().andExpect(status().isOk())
            .andExpect(jsonPath("$.status").value("VERIFIED"))
            .andExpect(jsonPath("$.verifiedAt").exists())
            .andExpect(jsonPath("$.cardPayments").value(true));
        // the request was signed with the brand's own keys
        String data = java.net.URLDecoder.decode(LIQPAY_REQUEST.get().split("&")[0].substring(5), StandardCharsets.UTF_8);
        String signature = java.net.URLDecoder.decode(LIQPAY_REQUEST.get().split("&")[1].substring(10),
            StandardCharsets.UTF_8);
        assertThat(signature).isEqualTo(LiqPayProvider.sign(data, "sandbox_private_0001"));
        assertThat(new String(Base64.getDecoder().decode(data), StandardCharsets.UTF_8))
            .contains("\"action\":\"status\"").contains("sandbox_i12345678");
        mvc.perform(get("/api/products/{id}/variants", product)).andExpect(jsonPath("$.paymentReady").value(true));

        // the switches alone keep the check; a new private key needs a new one
        save("sandbox_i12345678", "", false, true).andExpect(jsonPath("$.status").value("VERIFIED"))
            .andExpect(jsonPath("$.sandbox").value(false));
        save("sandbox_i12345678", "sandbox_private_0002", false, true)
            .andExpect(jsonPath("$.status").value("NOT_VERIFIED"))
            .andExpect(jsonPath("$.privateKeyMask").value("••••0002"));
    }

    @Test
    void keysLiqPayRefusesAreMarkedAsAnError() throws Exception {
        save("sandbox_i12345678", "sandbox_wrong_private", true, false);
        LIQPAY_ANSWER.set("{\"result\":\"error\",\"err_code\":\"invalid_signature\"}");
        verify().andExpect(status().isConflict())
            .andExpect(jsonPath("$.error.code").value("PAYMENT_KEYS_INVALID"));
        mvc.perform(get("/api/brand/payment-settings").with(asBrand(brand)))
            .andExpect(jsonPath("$.status").value("ERROR"))
            .andExpect(jsonPath("$.cardPayments").value(false));
    }

    @Test
    void keysAreValidatedAndCanBeRemoved() throws Exception {
        save("bad key!", "short", true, false)
            .andExpect(status().isBadRequest())
            .andExpect(jsonPath("$.error.code").value("PAYMENT_SETTINGS_INVALID"))
            .andExpect(jsonPath("$.error.fields.publicKey").value("PAYMENT_SETTINGS_INVALID"))
            .andExpect(jsonPath("$.error.fields.privateKey").value("PAYMENT_SETTINGS_INVALID"));
        // a public key alone (no stored private key) is not enough
        save("sandbox_i12345678", "", true, false).andExpect(status().isBadRequest())
            .andExpect(jsonPath("$.error.fields.privateKey").value("PAYMENT_SETTINGS_INVALID"));
        verify().andExpect(status().isConflict()).andExpect(jsonPath("$.error.code").value("PAYMENT_SETTINGS_INVALID"));

        save("sandbox_i12345678", "sandbox_private_0001", true, true);
        save("", "", true, true).andExpect(status().isOk())
            .andExpect(jsonPath("$.status").value("NOT_CONFIGURED"))
            .andExpect(jsonPath("$.publicKey").doesNotExist())
            .andExpect(jsonPath("$.codEnabled").value(true));
    }

    @Test
    void onlyBrandsReachTheSettings() throws Exception {
        mvc.perform(get("/api/brand/payment-settings").with(asBuyer(buyer(jdbc))))
            .andExpect(status().isForbidden());
        mvc.perform(get("/api/brand/payment-settings")).andExpect(status().isUnauthorized());
    }

    private ResultActions save(String publicKey, String privateKey, boolean sandbox, boolean cod) throws Exception {
        return mvc.perform(put("/api/brand/payment-settings").with(asBrand(brand)).with(csrf())
            .contentType(MediaType.APPLICATION_JSON)
            .content("{\"publicKey\":\"%s\",\"privateKey\":\"%s\",\"sandbox\":%s,\"codEnabled\":%s}"
                .formatted(publicKey, privateKey, sandbox, cod)));
    }

    private ResultActions verify() throws Exception {
        return mvc.perform(post("/api/brand/payment-settings/verify").with(asBrand(brand)).with(csrf()));
    }
}
