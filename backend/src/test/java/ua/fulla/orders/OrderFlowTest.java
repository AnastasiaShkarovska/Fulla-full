package ua.fulla.orders;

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

import com.jayway.jsonpath.JsonPath;
import io.zonky.test.db.AutoConfigureEmbeddedDatabase;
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
import org.springframework.test.web.servlet.request.RequestPostProcessor;

/**
 * Orders (ADR-0029): from the cart to brand orders, stock and prices checked again, the fake
 * card payment, the 15-minute reservation, «Мої замовлення» and the brand's part of each order.
 */
@SpringBootTest(properties = {
    "fulla.checkout.enabled=true",
    "fulla.payments.provider=fake",
    "fulla.checkout.max-orders-per-minute=1000",
})
@AutoConfigureMockMvc
@AutoConfigureEmbeddedDatabase(provider = ZONKY)
class OrderFlowTest {

    @Autowired
    MockMvc mvc;

    @Autowired
    JdbcClient jdbc;

    @Autowired
    OrderService orders;

    UUID lileya;
    UUID bevza;
    UUID dressS;
    UUID coatM;
    UUID buyer;

    @BeforeEach
    void catalogue() {
        lileya = brand(jdbc, "Lileya");
        bevza = brand(jdbc, "Bevza");
        dressS = variant(jdbc, publishedProduct(jdbc, lileya, "Сукня", 2400, null), "S", 5);
        coatM = variant(jdbc, publishedProduct(jdbc, bevza, "Пальто", 7000, null), "M", null);
        buyer = buyer(jdbc);
    }

    @Test
    void anOrderOfTwoBrandsBecomesTwoBrandOrders() throws Exception {
        addToCart(asBuyer(buyer), dressS, 2);
        addToCart(asBuyer(buyer), coatM, 1);

        String placed = place(asBuyer(buyer), "COD", 2 * 2400 + 7000)
            .andExpect(status().isCreated())
            .andExpect(jsonPath("$.paymentStatus").value("COD"))
            .andExpect(jsonPath("$.totalUah").value(11800))
            .andExpect(jsonPath("$.payment").doesNotExist())
            .andReturn().getResponse().getContentAsString();
        String number = JsonPath.read(placed, "$.orderNumber");
        assertThat(number).matches("FUL-\\d{4}-\\d{6}");

        mvc.perform(get("/api/me/orders/{n}", number).with(asBuyer(buyer)))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.brandOrders.length()").value(2))
            .andExpect(jsonPath("$.brandOrders[0].brandName").value("Bevza"))
            .andExpect(jsonPath("$.brandOrders[0].subtotalUah").value(7000))
            .andExpect(jsonPath("$.brandOrders[1].brandName").value("Lileya"))
            .andExpect(jsonPath("$.brandOrders[1].status").value("NEW"))
            .andExpect(jsonPath("$.brandOrders[1].items[0].size").value("S"))
            .andExpect(jsonPath("$.brandOrders[1].items[0].quantity").value(2))
            .andExpect(jsonPath("$.contact.phone").value("+380671234567"))
            .andExpect(jsonPath("$.delivery.method").value("NP_WAREHOUSE"));
        mvc.perform(get("/api/me/orders").with(asBuyer(buyer)))
            .andExpect(jsonPath("$[0].number").value(number))
            .andExpect(jsonPath("$[0].itemCount").value(3));

        // stock taken (unknown stock stays unknown), cart emptied
        assertThat(stock(jdbc, dressS)).isEqualTo(3);
        assertThat(stock(jdbc, coatM)).isNull();
        mvc.perform(get("/api/cart").with(asBuyer(buyer))).andExpect(jsonPath("$.itemCount").value(0));
    }

    @Test
    void stockAndPricesAreCheckedAgainWhenTheOrderIsPlaced() throws Exception {
        addToCart(asBuyer(buyer), dressS, 3);
        jdbc.sql("UPDATE product_variants SET stock = 2 WHERE id = :v").param("v", dressS).update();
        // the only line can't be ordered now: nothing to order
        place(asBuyer(buyer), "COD", 7200)
            .andExpect(status().isConflict())
            .andExpect(jsonPath("$.error.code").value("CART_EMPTY"));

        jdbc.sql("UPDATE product_variants SET stock = 5 WHERE id = :v").param("v", dressS).update();
        jdbc.sql("UPDATE products SET price_uah = 2500 WHERE id = (SELECT product_id FROM product_variants WHERE id = :v)")
            .param("v", dressS).update();
        // the buyer saw 3 × 2400
        place(asBuyer(buyer), "COD", 7200)
            .andExpect(status().isConflict())
            .andExpect(jsonPath("$.error.code").value("PRICE_CHANGED"));
        place(asBuyer(buyer), "COD", 7500).andExpect(status().isCreated());
        assertThat(jdbc.sql("SELECT unit_price_uah FROM order_items WHERE variant_id = :v").param("v", dressS)
            .query(Integer.class).single()).isEqualTo(2500);
        assertThat(stock(jdbc, dressS)).isEqualTo(2);
    }

    @Test
    void onlyTheAvailableLinesAreOrderedTheOthersStayInTheCart() throws Exception {
        addToCart(asBuyer(buyer), dressS, 1);
        addToCart(asBuyer(buyer), coatM, 1);
        // the coat is withdrawn while it is in the cart
        jdbc.sql("UPDATE products SET status = 'draft', published_at = NULL WHERE id = (SELECT product_id FROM product_variants WHERE id = :v)")
            .param("v", coatM).update();
        mvc.perform(get("/api/cart").with(asBuyer(buyer)))
            .andExpect(jsonPath("$.totalUah").value(2400))
            .andExpect(jsonPath("$.readyForCheckout").value(true));

        String placed = place(asBuyer(buyer), "COD", 2400)
            .andExpect(status().isCreated())
            .andExpect(jsonPath("$.totalUah").value(2400))
            .andReturn().getResponse().getContentAsString();
        String number = JsonPath.read(placed, "$.orderNumber");
        mvc.perform(get("/api/me/orders/{n}", number).with(asBuyer(buyer)))
            .andExpect(jsonPath("$.brandOrders.length()").value(1))
            .andExpect(jsonPath("$.brandOrders[0].brandName").value("Lileya"));
        assertThat(stock(jdbc, dressS)).isEqualTo(4);
        // the withdrawn coat is still in the cart, and the cart can't be ordered again
        mvc.perform(get("/api/cart").with(asBuyer(buyer)))
            .andExpect(jsonPath("$.groups.length()").value(1))
            .andExpect(jsonPath("$.groups[0].items[0].name").value("Пальто"))
            .andExpect(jsonPath("$.groups[0].items[0].unavailableReason").value("WITHDRAWN"))
            .andExpect(jsonPath("$.readyForCheckout").value(false));
        place(asBuyer(buyer), "COD", 7000)
            .andExpect(status().isConflict())
            .andExpect(jsonPath("$.error.code").value("CART_EMPTY"));
    }

    @Test
    void anEmptyCartAndAnInvalidFormAreRefused() throws Exception {
        place(asBuyer(buyer), "COD", 100)
            .andExpect(status().isConflict())
            .andExpect(jsonPath("$.error.code").value("CART_EMPTY"));
        addToCart(asBuyer(buyer), dressS, 1);
        mvc.perform(post("/api/checkout/orders").with(asBuyer(buyer)).with(csrf())
                .contentType(MediaType.APPLICATION_JSON)
                .content("""
                    {"firstName":"Софія","lastName":"","phone":"12345","email":"sofia@example.com",
                     "deliveryMethod":"NP_COURIER","cityRef":"mock-kyiv","cityName":"Київ","address":"",
                     "paymentMethod":"COD","expectedTotalUah":2400,"acceptTerms":false}
                    """))
            .andExpect(status().isBadRequest())
            .andExpect(jsonPath("$.error.code").value("CHECKOUT_NAME_INVALID"))
            .andExpect(jsonPath("$.error.fields.lastName").value("CHECKOUT_NAME_INVALID"))
            .andExpect(jsonPath("$.error.fields.phone").value("CHECKOUT_PHONE_INVALID"))
            .andExpect(jsonPath("$.error.fields.address").value("DELIVERY_INVALID"))
            .andExpect(jsonPath("$.error.fields.acceptTerms").value("TERMS_NOT_ACCEPTED"));
        assertThat(stock(jdbc, dressS)).isEqualTo(5);
    }

    @Test
    void aCardOrderIsHiddenFromTheBrandUntilPaid() throws Exception {
        addToCart(asBuyer(buyer), dressS, 1);
        String placed = place(asBuyer(buyer), "CARD", 2400)
            .andExpect(status().isCreated())
            .andExpect(jsonPath("$.paymentStatus").value("PENDING"))
            .andExpect(jsonPath("$.payment.method").value("GET"))
            .andReturn().getResponse().getContentAsString();
        String url = JsonPath.read(placed, "$.payment.url");
        assertThat(url).startsWith("/checkout/pay/fake?payment=");
        String paymentId = url.substring(url.indexOf('=') + 1, url.indexOf('&'));
        String number = JsonPath.read(placed, "$.orderNumber");

        mvc.perform(get("/api/brand/orders").with(asBrand(lileya))).andExpect(jsonPath("$.orders.length()").value(0));
        mvc.perform(get("/api/me/orders/{n}", number).with(asBuyer(buyer)))
            .andExpect(jsonPath("$.reservedUntil").isString());

        mvc.perform(post("/api/payments/fake/{p}/complete", paymentId).with(csrf())
                .contentType(MediaType.APPLICATION_JSON).content("{\"success\":true}"))
            .andExpect(status().isNoContent());
        mvc.perform(get("/api/me/orders/{n}", number).with(asBuyer(buyer)))
            .andExpect(jsonPath("$.paymentStatus").value("PAID"))
            .andExpect(jsonPath("$.reservedUntil").doesNotExist());
        mvc.perform(get("/api/brand/orders").with(asBrand(lileya)))
            .andExpect(jsonPath("$.newCount").value(1))
            .andExpect(jsonPath("$.orders[0].orderNumber").value(number))
            .andExpect(jsonPath("$.orders[0].paymentStatus").value("PAID"));
        assertThat(stock(jdbc, dressS)).isEqualTo(4);
    }

    @Test
    void aFailedCardPaymentReleasesTheStockAndCanBeRetried() throws Exception {
        addToCart(asBuyer(buyer), dressS, 2);
        String placed = place(asBuyer(buyer), "CARD", 4800).andReturn().getResponse().getContentAsString();
        String number = JsonPath.read(placed, "$.orderNumber");
        String url = JsonPath.read(placed, "$.payment.url");
        assertThat(stock(jdbc, dressS)).isEqualTo(3);

        mvc.perform(post("/api/payments/fake/{p}/complete", url.substring(url.indexOf('=') + 1, url.indexOf('&')))
                .with(csrf()).contentType(MediaType.APPLICATION_JSON).content("{\"success\":false}"))
            .andExpect(status().isNoContent());
        mvc.perform(get("/api/checkout/orders/{n}", number).with(asBuyer(buyer)))
            .andExpect(jsonPath("$.paymentStatus").value("FAILED"));
        assertThat(stock(jdbc, dressS)).isEqualTo(5);

        // «Спробувати ще раз»: the stock is taken again and a new payment starts
        mvc.perform(post("/api/checkout/orders/{n}/pay", number).with(asBuyer(buyer)).with(csrf()))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.url").value(org.hamcrest.Matchers.startsWith("/checkout/pay/fake")));
        assertThat(stock(jdbc, dressS)).isEqualTo(3);
        mvc.perform(get("/api/checkout/orders/{n}", number).with(asBuyer(buyer)))
            .andExpect(jsonPath("$.paymentStatus").value("PENDING"));
    }

    @Test
    void anUnpaidReservationExpiresAfterItsTime() throws Exception {
        addToCart(asBuyer(buyer), dressS, 2);
        String number = JsonPath.read(place(asBuyer(buyer), "CARD", 4800).andReturn().getResponse()
            .getContentAsString(), "$.orderNumber");
        // ADR-0033: the reservation is the brand order's
        jdbc.sql("""
                UPDATE brand_orders SET reserved_until = now() - interval '1 minute'
                WHERE order_id = (SELECT id FROM orders WHERE number = :n)
                """)
            .param("n", number).update();

        assertThat(orders.releaseExpired()).isEqualTo(1);
        assertThat(orders.releaseExpired()).isZero();
        assertThat(stock(jdbc, dressS)).isEqualTo(5);
        mvc.perform(get("/api/me/orders/{n}", number).with(asBuyer(buyer)))
            .andExpect(jsonPath("$.paymentStatus").value("FAILED"));
    }

    @Test
    void aGuestSeesOnlyTheOrdersOfThisBrowser() throws Exception {
        jakarta.servlet.http.Cookie guest = new jakarta.servlet.http.Cookie("FULLA_CART", UUID.randomUUID().toString());
        addToCart(r -> { r.setCookies(guest); return r; }, dressS, 1);
        String number = JsonPath.read(place(r -> { r.setCookies(guest); return r; }, "COD", 2400)
            .andExpect(status().isCreated()).andReturn().getResponse().getContentAsString(), "$.orderNumber");

        mvc.perform(get("/api/checkout/orders/{n}", number).cookie(guest)).andExpect(status().isOk());
        mvc.perform(get("/api/checkout/orders/{n}", number)).andExpect(status().isNotFound());
        mvc.perform(get("/api/checkout/orders/{n}", number).with(asBuyer(buyer))).andExpect(status().isNotFound());
        mvc.perform(get("/api/me/orders/{n}", number).with(asBuyer(buyer))).andExpect(status().isNotFound());
    }

    @Test
    void aBrandSeesAndHandlesOnlyItsOwnBrandOrders() throws Exception {
        addToCart(asBuyer(buyer), dressS, 1);
        addToCart(asBuyer(buyer), coatM, 1);
        place(asBuyer(buyer), "COD", 9400).andExpect(status().isCreated());

        String list = mvc.perform(get("/api/brand/orders").with(asBrand(lileya)))
            .andExpect(jsonPath("$.orders.length()").value(1))
            .andExpect(jsonPath("$.orders[0].subtotalUah").value(2400))
            .andExpect(jsonPath("$.orders[0].buyerName").value("Софія Шевченко"))
            .andReturn().getResponse().getContentAsString();
        String lileyaOrder = JsonPath.read(list, "$.orders[0].id");

        // Bevza never sees Lileya's part, not even by its ID
        mvc.perform(get("/api/brand/orders").with(asBrand(bevza)))
            .andExpect(jsonPath("$.orders[0].subtotalUah").value(7000));
        mvc.perform(get("/api/brand/orders/{id}", lileyaOrder).with(asBrand(bevza)))
            .andExpect(status().isNotFound());
        mvc.perform(post("/api/brand/orders/{id}/confirm", lileyaOrder).with(asBrand(bevza)).with(csrf()))
            .andExpect(status().isNotFound());

        mvc.perform(get("/api/brand/orders/{id}", lileyaOrder).with(asBrand(lileya)))
            .andExpect(jsonPath("$.contact.lastName").value("Шевченко"))
            .andExpect(jsonPath("$.delivery.warehouseName").value("Відділення №1"))
            .andExpect(jsonPath("$.items[0].name").value("Сукня"));

        // NEW → SHIPPED is not allowed: confirm first
        ship(lileyaOrder, "20450000000000").andExpect(status().isConflict())
            .andExpect(jsonPath("$.error.code").value("INVALID_STATE"));
        mvc.perform(post("/api/brand/orders/{id}/confirm", lileyaOrder).with(asBrand(lileya)).with(csrf()))
            .andExpect(jsonPath("$.status").value("CONFIRMED"));
        ship(lileyaOrder, "123").andExpect(status().isBadRequest())
            .andExpect(jsonPath("$.error.code").value("TTN_INVALID"));
        ship(lileyaOrder, "2045 0000 0000 00").andExpect(status().isOk())
            .andExpect(jsonPath("$.status").value("SHIPPED"))
            .andExpect(jsonPath("$.ttn").value("20450000000000"))
            .andExpect(jsonPath("$.trackingUrl").value("https://novaposhta.ua/tracking/?cargo_number=20450000000000"));
        mvc.perform(post("/api/brand/orders/{id}/deliver", lileyaOrder).with(asBrand(lileya)).with(csrf()))
            .andExpect(jsonPath("$.status").value("DELIVERED"));
        mvc.perform(get("/api/brand/orders").with(asBrand(lileya))).andExpect(jsonPath("$.newCount").value(0));

        String today = java.time.LocalDate.now(OrderService.KYIV).toString();
        mvc.perform(get("/api/brand/orders/report").param("from", today).param("to", today).with(asBrand(lileya)))
            .andExpect(jsonPath("$.ordersCount").value(1))
            .andExpect(jsonPath("$.salesUah").value(2400))
            .andExpect(jsonPath("$.deliveredUah").value(2400));
    }

    @Test
    void aCancelledBrandOrderGivesItsStockBack() throws Exception {
        addToCart(asBuyer(buyer), dressS, 2);
        place(asBuyer(buyer), "COD", 4800).andExpect(status().isCreated());
        String id = JsonPath.read(mvc.perform(get("/api/brand/orders").with(asBrand(lileya)))
            .andReturn().getResponse().getContentAsString(), "$.orders[0].id");

        mvc.perform(post("/api/brand/orders/{id}/cancel", id).with(asBrand(lileya)).with(csrf())
                .contentType(MediaType.APPLICATION_JSON).content("{\"reason\":\"  \"}"))
            .andExpect(status().isBadRequest())
            .andExpect(jsonPath("$.error.code").value("CANCEL_REASON_REQUIRED"));
        mvc.perform(post("/api/brand/orders/{id}/cancel", id).with(asBrand(lileya)).with(csrf())
                .contentType(MediaType.APPLICATION_JSON).content("{\"reason\":\"Немає в наявності\"}"))
            .andExpect(jsonPath("$.status").value("CANCELLED"))
            .andExpect(jsonPath("$.cancelReason").value("Немає в наявності"));
        assertThat(stock(jdbc, dressS)).isEqualTo(5);
        // a cancelled order is final
        mvc.perform(post("/api/brand/orders/{id}/confirm", id).with(asBrand(lileya)).with(csrf()))
            .andExpect(status().isConflict());
    }

    @Test
    void ordersNumbersAreReadable() {
        assertThat(OrderService.orderNumber(2026, 123)).isEqualTo("FUL-2026-000123");
        assertThat(CheckoutForm.normalizePhone("+38 (067) 123-45-67")).isEqualTo("+380671234567");
        assertThat(CheckoutForm.normalizePhone("0671234567")).isEqualTo("+380671234567");
        assertThat(CheckoutForm.normalizePhone("671234567")).isEqualTo("+380671234567");
        for (String bad : List.of("+1 202 555 0100", "06712345", "abc", "+380 67 123 45 678")) {
            assertThat(CheckoutForm.normalizePhone(bad)).as(bad).isNull();
        }
    }

    private ResultActions ship(String id, String ttn) throws Exception {
        return mvc.perform(post("/api/brand/orders/{id}/ship", id).with(asBrand(lileya)).with(csrf())
            .contentType(MediaType.APPLICATION_JSON).content("{\"ttn\":\"" + ttn + "\"}"));
    }

    private void addToCart(RequestPostProcessor who, UUID variantId, int quantity) throws Exception {
        mvc.perform(post("/api/cart/items").with(who).with(csrf()).contentType(MediaType.APPLICATION_JSON)
                .content("{\"variantId\":\"" + variantId + "\",\"quantity\":" + quantity + "}"))
            .andExpect(status().isOk());
    }

    private ResultActions place(RequestPostProcessor who, String payment, int expectedTotal) throws Exception {
        return mvc.perform(post("/api/checkout/orders").with(who).with(csrf())
            .contentType(MediaType.APPLICATION_JSON)
            .content("""
                {"firstName":"Софія","lastName":"Шевченко","phone":"067 123 45 67","email":"Sofia@Example.com",
                 "deliveryMethod":"NP_WAREHOUSE","cityRef":"mock-kyiv","cityName":"Київ",
                 "warehouseRef":"mock-kyiv-w1","warehouseName":"Відділення №1",
                 "paymentMethod":"%s","expectedTotalUah":%d,"acceptTerms":true}
                """.formatted(payment, expectedTotal)));
    }
}
