package ua.fulla.common;

import static io.zonky.test.db.AutoConfigureEmbeddedDatabase.DatabaseProvider.ZONKY;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.csrf;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;
import static ua.fulla.CheckoutTestSupport.asBrand;
import static ua.fulla.CheckoutTestSupport.asBuyer;
import static ua.fulla.CheckoutTestSupport.brand;
import static ua.fulla.CheckoutTestSupport.buyer;

import io.zonky.test.db.AutoConfigureEmbeddedDatabase;
import java.util.UUID;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.http.MediaType;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.test.web.servlet.MockMvc;

/**
 * ADR-0029: with {@code fulla.checkout.enabled} off (the default) nothing new exists: every
 * checkout endpoint answers 404 and {@code GET /api/config} says so to the SPA.
 */
@SpringBootTest
@AutoConfigureMockMvc
@AutoConfigureEmbeddedDatabase(provider = ZONKY)
class CheckoutFlagTest {

    @Autowired
    MockMvc mvc;

    @Autowired
    JdbcClient jdbc;

    @Test
    void configSaysCheckoutIsOff() throws Exception {
        mvc.perform(get("/api/config"))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.checkoutEnabled").value(false))
            // The QR code of a payment is built from it (FULLA_PUBLIC_BASE_URL, no trailing «/»).
            .andExpect(jsonPath("$.publicBaseUrl").value("http://localhost:5173"));
    }

    @Test
    void everyCheckoutEndpointIsNotFound() throws Exception {
        UUID id = UUID.randomUUID();
        UUID buyer = buyer(jdbc);
        UUID brand = brand(jdbc, "Lileya");
        String[] publicGets = {"/api/cart", "/api/products/" + id + "/variants",
            "/api/delivery/cities?q=Київ", "/api/delivery/warehouses?cityRef=x", "/api/checkout/orders/FUL-2026-000001"};
        for (String path : publicGets) {
            mvc.perform(get(path)).andExpect(status().isNotFound())
                .andExpect(jsonPath("$.error.code").value("NOT_FOUND"));
        }
        mvc.perform(post("/api/cart/items").with(csrf()).contentType(MediaType.APPLICATION_JSON)
                .content("{\"variantId\":\"" + id + "\",\"quantity\":1}"))
            .andExpect(status().isNotFound());
        mvc.perform(post("/api/checkout/orders").with(csrf()).contentType(MediaType.APPLICATION_JSON).content("{}"))
            .andExpect(status().isNotFound());
        mvc.perform(post("/api/payments/liqpay/callback/" + id).contentType(MediaType.APPLICATION_FORM_URLENCODED).param("data", "e30=").param("signature", "x"))
            .andExpect(status().isNotFound());
        mvc.perform(get("/api/me/orders").with(asBuyer(buyer))).andExpect(status().isNotFound());
        mvc.perform(get("/api/brand/orders").with(asBrand(brand))).andExpect(status().isNotFound());
        mvc.perform(get("/api/brand/payment-settings").with(asBrand(brand))).andExpect(status().isNotFound());
        mvc.perform(post("/api/brand/payment-settings/verify").with(asBrand(brand)).with(csrf()))
            .andExpect(status().isNotFound());
        mvc.perform(get("/api/brand/products/" + id + "/variants").with(asBrand(brand)))
            .andExpect(status().isNotFound());
    }
}
