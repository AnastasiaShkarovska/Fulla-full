package ua.fulla.orders;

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
import ua.fulla.bonus.BonusService;

/**
 * ADR-0033, the default {@code fulla.platform-funded-discounts=false}: the money goes to the brand,
 * so FULLA's own discounts don't apply — no promo code, no bonuses (spent or earned), no
 * «Щасливий свайп» — while the brand's own sale price does.
 */
@SpringBootTest(properties = {
    "fulla.checkout.enabled=true",
    "fulla.payments.provider=fake",
    "fulla.checkout.max-orders-per-minute=1000",
    // its own context and database: the orders made here don't show up in OrderFlowTest
    "fulla.test.context=platform-discounts-off",
})
@AutoConfigureMockMvc
@AutoConfigureEmbeddedDatabase(provider = ZONKY)
class PlatformDiscountsOffTest {

    @Autowired
    MockMvc mvc;

    @Autowired
    JdbcClient jdbc;

    @Autowired
    OrderService orders;

    @Autowired
    BonusService bonuses;

    UUID lileya;
    UUID dress;
    UUID dressS;
    UUID buyer;

    @BeforeEach
    void catalogue() {
        lileya = brand(jdbc, "Lileya");
        dress = publishedProduct(jdbc, lileya, "Сукня", 2000, null);
        dressS = variant(jdbc, dress, "S", 50);
        buyer = buyer(jdbc);
        jdbc.sql("INSERT INTO bonus_ledger (buyer_id, amount_uah, reason) VALUES (:b, 1000, 'cashback')")
            .param("b", buyer).update();
    }

    @Test
    void theConfigSaysTheyAreOff() throws Exception {
        mvc.perform(get("/api/config")).andExpect(jsonPath("$.platformFundedDiscounts").value(false));
    }

    @Test
    void theBrandsSaleWorksButPromoCodesAndBonusesDont() throws Exception {
        jdbc.sql("UPDATE products SET old_price_uah = 2500 WHERE id = :id").param("id", dress).update();
        addToCart();
        mvc.perform(post("/api/checkout/quote").with(asBuyer(buyer)).with(csrf())
                .contentType(MediaType.APPLICATION_JSON).content("{\"promoCode\":null,\"useBonuses\":true}"))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.saleSavingsUah").value(500))
            .andExpect(jsonPath("$.discounts").isEmpty())
            .andExpect(jsonPath("$.bonuses").doesNotExist())
            .andExpect(jsonPath("$.totalUah").value(2000))
            .andExpect(jsonPath("$.paymentMethods[0]").value("CARD"))
            .andExpect(jsonPath("$.paymentMethods[1]").value("COD"));
        mvc.perform(post("/api/checkout/promo").with(asBuyer(buyer)).with(csrf())
                .contentType(MediaType.APPLICATION_JSON).content("{\"code\":\"FULLA10\"}"))
            .andExpect(status().isNotFound())
            .andExpect(jsonPath("$.error.code").value("PROMO_NOT_FOUND"));

        String placed = place(2000, true).andExpect(status().isCreated())
            .andReturn().getResponse().getContentAsString();
        assertThat(bonuses.balance(buyer)).isEqualTo(1000); // nothing spent
        UUID part = jdbc.sql("""
                SELECT bo.id FROM brand_orders bo JOIN orders o ON o.id = bo.order_id WHERE o.number = :n
                """).param("n", (String) JsonPath.read(placed, "$.orderNumber")).query(UUID.class).single();
        assertThat(jdbc.sql("SELECT amount_uah FROM brand_orders WHERE id = :id").param("id", part)
            .query(Integer.class).single()).isEqualTo(2000);

        orders.confirm(lileya, part);
        orders.ship(lileya, part, "20450000000001");
        orders.deliver(lileya, part);
        assertThat(bonuses.balance(buyer)).isEqualTo(1000); // no cashback
    }

    @Test
    void thereIsNoLuckySwipe() throws Exception {
        for (int i = 0; i < 70; i++) {
            UUID card = publishedProduct(jdbc, lileya, "Свайп " + i, 1000, null);
            jdbc.sql("INSERT INTO buyer_swipes (buyer_id, product_id, swiped_at) VALUES (:b, :p, clock_timestamp())")
                .param("b", buyer).param("p", card).update();
        }
        mvc.perform(post("/api/feed/lucky").with(asBuyer(buyer)).with(csrf()).contentType(MediaType.APPLICATION_JSON)
                .content("{\"productId\":\"" + dress + "\"}"))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.offer").isEmpty());
        assertThat(jdbc.sql("SELECT count(*) FROM lucky_offers WHERE buyer_id = :b").param("b", buyer)
            .query(Integer.class).single()).isZero();
    }

    private void addToCart() throws Exception {
        mvc.perform(post("/api/cart/items").with(asBuyer(buyer)).with(csrf()).contentType(MediaType.APPLICATION_JSON)
            .content("{\"variantId\":\"" + dressS + "\",\"quantity\":1}")).andExpect(status().isOk());
    }

    private ResultActions place(int expectedTotal, boolean useBonuses) throws Exception {
        return mvc.perform(post("/api/checkout/orders").with(asBuyer(buyer)).with(csrf())
            .contentType(MediaType.APPLICATION_JSON)
            .content("""
                {"firstName":"Софія","lastName":"Шевченко","phone":"067 123 45 67","email":"s@example.com",
                 "deliveryMethod":"NP_WAREHOUSE","cityRef":"mock-kyiv","cityName":"Київ",
                 "warehouseRef":"mock-kyiv-w1","warehouseName":"Відділення №1",
                 "paymentMethod":"COD","expectedTotalUah":%d,"acceptTerms":true,"useBonuses":%s}
                """.formatted(expectedTotal, useBonuses)));
    }
}
