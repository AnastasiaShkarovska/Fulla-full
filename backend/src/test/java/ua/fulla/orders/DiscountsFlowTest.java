package ua.fulla.orders;

import static io.zonky.test.db.AutoConfigureEmbeddedDatabase.DatabaseProvider.ZONKY;
import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.csrf;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;
import static ua.fulla.CheckoutTestSupport.asBrand;
import static ua.fulla.CheckoutTestSupport.asBuyer;
import static ua.fulla.CheckoutTestSupport.brand;
import static ua.fulla.CheckoutTestSupport.buyer;
import static ua.fulla.CheckoutTestSupport.publishedProduct;
import static ua.fulla.CheckoutTestSupport.variant;

import com.jayway.jsonpath.JsonPath;
import io.zonky.test.db.AutoConfigureEmbeddedDatabase;
import java.util.ArrayList;
import java.util.List;
import java.util.UUID;
import java.util.concurrent.Callable;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;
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
import ua.fulla.bonus.BonusService;

/**
 * «Знижки й акції» end to end: the brand's sale (and its end), promo codes (every error and the
 * race for the last use), «Щасливий свайп» (one active offer), FULLA+, bonuses (the 30 % limit,
 * cashback on delivery, given back on cancel), «Вподобане подешевшало» and «Акції» in the search.
 */
@SpringBootTest(properties = {
    "fulla.checkout.enabled=true",
    "fulla.payments.provider=fake",
    "fulla.checkout.max-orders-per-minute=1000",
    // FULLA's own discounts are off by default since ADR-0033; this class covers the model in which
    // FULLA pays for them (PlatformDiscountsOffTest covers the default)
    "fulla.platform-funded-discounts=true",
    // its own context and database: the orders made here don't show up in OrderFlowTest
    "fulla.test.context=discounts",
})
@AutoConfigureMockMvc
@AutoConfigureEmbeddedDatabase(provider = ZONKY)
class DiscountsFlowTest {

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
        dress = publishedProduct(jdbc, lileya, "Сукня акційна", 2000, null);
        dressS = variant(jdbc, dress, "S", 50);
        buyer = buyer(jdbc);
    }

    // ---------- 1. the brand's sale ----------

    @Test
    void aSaleShowsOnTheCardAndIsChargedUntilItEnds() throws Exception {
        sale(dress, 2500, "now() + interval '2 days'");
        String card = "$.items[?(@.id == '" + dress + "')]";
        mvc.perform(get("/api/feed"))
            .andExpect(jsonPath(card + ".priceUah").value(2000))
            .andExpect(jsonPath(card + ".oldPriceUah").value(2500))
            .andExpect(jsonPath(card + ".discountPercent").value(20))
            .andExpect(jsonPath(card + ".saleEndsAt").exists());
        addToCart(asBuyer(buyer), dressS, 1);
        mvc.perform(get("/api/cart").with(asBuyer(buyer)))
            .andExpect(jsonPath("$.groups[0].items[0].priceUah").value(2000))
            .andExpect(jsonPath("$.groups[0].items[0].oldPriceUah").value(2500));
        quote(asBuyer(buyer), null, false)
            .andExpect(jsonPath("$.itemsUah").value(2000))
            .andExpect(jsonPath("$.saleSavingsUah").value(500))
            .andExpect(jsonPath("$.totalUah").value(2000));

        // the sale is over: the old price is the price again, everywhere
        jdbc.sql("UPDATE products SET sale_ends_at = now() - interval '1 minute' WHERE id = :id").param("id", dress)
            .update();
        mvc.perform(get("/api/feed"))
            .andExpect(jsonPath(card + ".priceUah").value(2500))
            .andExpect(jsonPath(card + ".oldPriceUah").isEmpty())
            .andExpect(jsonPath(card + ".discountPercent").isEmpty());
        place(asBuyer(buyer), 2000, null, false).andExpect(status().isConflict())
            .andExpect(jsonPath("$.error.code").value("PRICE_CHANGED"));
        place(asBuyer(buyer), 2500, null, false).andExpect(status().isCreated());
    }

    @Test
    void theBrandFormRefusesAnOldPriceThatIsNotHigher() throws Exception {
        String card = """
            {"name":"Сорочка","priceUah":2000,"photoUrl":"https://example.com/s.jpg",
             "productUrl":"https://example.com/s","oldPriceUah":%s,"saleEndsOn":%s}
            """;
        mvc.perform(post("/api/brand/products").with(asBrand(lileya)).with(csrf())
                .contentType(MediaType.APPLICATION_JSON).content(card.formatted("2000", "null")))
            .andExpect(status().isBadRequest())
            .andExpect(jsonPath("$.error.code").value("CARD_INVALID_OLD_PRICE"))
            .andExpect(jsonPath("$.error.fields.oldPriceUah").value("CARD_INVALID_OLD_PRICE"));
        mvc.perform(post("/api/brand/products").with(asBrand(lileya)).with(csrf())
                .contentType(MediaType.APPLICATION_JSON).content(card.formatted("null", "\"2026-12-31\"")))
            .andExpect(status().isBadRequest())
            .andExpect(jsonPath("$.error.fields.saleEndsOn").value("CARD_INVALID_OLD_PRICE"));
        String created = mvc.perform(post("/api/brand/products").with(asBrand(lileya)).with(csrf())
                .contentType(MediaType.APPLICATION_JSON).content(card.formatted("2400", "\"2026-12-31\"")))
            .andExpect(status().isCreated())
            .andExpect(jsonPath("$.oldPriceUah").value(2400))
            .andExpect(jsonPath("$.saleEndsOn").value("2026-12-31"))
            .andReturn().getResponse().getContentAsString();
        String id = JsonPath.read(created, "$.id");
        // the sale lasts to the end of 31 December in Kyiv
        assertThat(jdbc.sql("SELECT sale_ends_at = TIMESTAMPTZ '2027-01-01 00:00 Europe/Kyiv' FROM products"
            + " WHERE id = CAST(:id AS uuid)").param("id", id).query(Boolean.class).single()).isTrue();
        // an edit without the fields ends the sale
        mvc.perform(put("/api/brand/products/{id}", id).with(asBrand(lileya)).with(csrf())
                .contentType(MediaType.APPLICATION_JSON).content(card.formatted("null", "null")))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.oldPriceUah").doesNotExist());
    }

    @Test
    void salesAreASearchFilterASortAndACount() throws Exception {
        UUID small = publishedProduct(jdbc, lileya, "Спідниця", 900, null);
        UUID big = publishedProduct(jdbc, lileya, "Пальто", 3000, null);
        sale(small, 1000, null);   // −10 %
        sale(big, 6000, null);     // −50 %
        mvc.perform(get("/api/sales/summary")).andExpect(jsonPath("$.count").value(2));
        mvc.perform(get("/api/search").param("sale", "1").param("sort", "discount"))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.totalItems").value(2))
            .andExpect(jsonPath("$.items[0].id").value(big.toString()))
            .andExpect(jsonPath("$.items[0].discountPercent").value(50))
            .andExpect(jsonPath("$.items[1].id").value(small.toString()));
        mvc.perform(get("/api/search").param("q", "сукня").param("sale", "1"))
            .andExpect(jsonPath("$.totalItems").value(0));
    }

    // ---------- 3. promo codes ----------

    @Test
    void fulla10IsMinusTenPercentOnTheFirstOrderOnly() throws Exception {
        addToCart(asBuyer(buyer), dressS, 1);
        mvc.perform(post("/api/checkout/promo").with(asBuyer(buyer)).with(csrf())
                .contentType(MediaType.APPLICATION_JSON).content("{\"code\":\" fulla10 \"}"))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.promoCode").value("FULLA10"))
            .andExpect(jsonPath("$.discounts[0].kind").value("PROMO"))
            .andExpect(jsonPath("$.discounts[0].amountUah").value(200))
            .andExpect(jsonPath("$.discounts[0].percent").value(10))
            .andExpect(jsonPath("$.totalUah").value(1800));
        String placed = place(asBuyer(buyer), 1800, "fulla10", false).andExpect(status().isCreated())
            .andReturn().getResponse().getContentAsString();
        mvc.perform(get("/api/me/orders/{n}", JsonPath.<String>read(placed, "$.orderNumber")).with(asBuyer(buyer)))
            .andExpect(jsonPath("$.itemsUah").value(2000))
            .andExpect(jsonPath("$.discounts[0].code").value("FULLA10"))
            .andExpect(jsonPath("$.totalUah").value(1800));

        addToCart(asBuyer(buyer), dressS, 1);
        promo(asBuyer(buyer), "FULLA10").andExpect(status().isConflict())
            .andExpect(jsonPath("$.error.code").value("PROMO_ALREADY_USED"))
            .andExpect(jsonPath("$.error.fields.promoCode").value("PROMO_ALREADY_USED"));
        place(asBuyer(buyer), 1800, "FULLA10", false).andExpect(status().isConflict())
            .andExpect(jsonPath("$.error.code").value("PROMO_ALREADY_USED"));
    }

    @Test
    void everyPromoErrorHasItsCode() throws Exception {
        jdbc.sql("""
                INSERT INTO promo_codes (code, percent, ends_at) VALUES ('OLD', 10, now() - interval '1 day');
                INSERT INTO promo_codes (code, percent, starts_at) VALUES ('SOON', 10, now() + interval '1 day');
                INSERT INTO promo_codes (code, amount_uah, min_order_uah) VALUES ('BIG', 300, 5000);
                INSERT INTO promo_codes (code, percent, active) VALUES ('OFF', 10, false);
                INSERT INTO promo_codes (code, percent, max_uses, used_count) VALUES ('GONE', 10, 3, 3);
                """).update();
        addToCart(asBuyer(buyer), dressS, 1);
        promo(asBuyer(buyer), "NOPE").andExpect(status().isNotFound())
            .andExpect(jsonPath("$.error.code").value("PROMO_NOT_FOUND"));
        promo(asBuyer(buyer), "OFF").andExpect(status().isNotFound());
        promo(asBuyer(buyer), "OLD").andExpect(status().isConflict())
            .andExpect(jsonPath("$.error.code").value("PROMO_EXPIRED"));
        promo(asBuyer(buyer), "SOON").andExpect(jsonPath("$.error.code").value("PROMO_EXPIRED"));
        promo(asBuyer(buyer), "GONE").andExpect(jsonPath("$.error.code").value("PROMO_EXPIRED"));
        promo(asBuyer(buyer), "BIG").andExpect(status().isConflict())
            .andExpect(jsonPath("$.error.code").value("PROMO_MIN_ORDER"));
        addToCart(asBuyer(buyer), dressS, 2); // 3 × 2000 = 6000
        promo(asBuyer(buyer), "BIG").andExpect(status().isOk())
            .andExpect(jsonPath("$.totalUah").value(5700));
    }

    @Test
    void twoOrdersRaceForTheLastUseAndOnlyOneGetsIt() throws Exception {
        jdbc.sql("INSERT INTO promo_codes (code, percent, max_uses) VALUES ('LAST', 10, 1)").update();
        UUID other = buyer(jdbc);
        addToCart(asBuyer(buyer), dressS, 1);
        addToCart(asBuyer(other), dressS, 1);
        CountDownLatch start = new CountDownLatch(1);
        ExecutorService pool = Executors.newFixedThreadPool(2);
        List<Future<Integer>> results = new ArrayList<>();
        for (UUID who : List.of(buyer, other)) {
            Callable<Integer> call = () -> {
                start.await();
                return place(asBuyer(who), 1800, "LAST", false).andReturn().getResponse().getStatus();
            };
            results.add(pool.submit(call));
        }
        start.countDown();
        List<Integer> statuses = new ArrayList<>();
        for (Future<Integer> f : results) {
            statuses.add(f.get());
        }
        pool.shutdown();
        assertThat(statuses).containsExactlyInAnyOrder(201, 409);
        assertThat(jdbc.sql("SELECT used_count FROM promo_codes WHERE code = 'LAST'").query(Integer.class).single())
            .isEqualTo(1);
        assertThat(jdbc.sql("SELECT count(*) FROM orders WHERE promo_code = 'LAST'").query(Integer.class).single())
            .isEqualTo(1);
    }

    // ---------- 5. «Щасливий свайп» ----------

    @Test
    void aBuyerHasAtMostOneActiveLuckyOfferAndTheOrderUsesIt() throws Exception {
        UUID coat = publishedProduct(jdbc, lileya, "Пальто", 5000, null);
        swipes(buyer, 60);
        String first = mvc.perform(post("/api/feed/lucky").with(asBuyer(buyer)).with(csrf())
                .contentType(MediaType.APPLICATION_JSON).content("{\"productId\":\"" + dress + "\"}"))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.offer.productId").value(dress.toString()))
            .andExpect(jsonPath("$.offer.percent").value(10))
            .andReturn().getResponse().getContentAsString();
        swipes(buyer, 60);
        // still the same offer, not a second one
        mvc.perform(post("/api/feed/lucky").with(asBuyer(buyer)).with(csrf())
                .contentType(MediaType.APPLICATION_JSON).content("{\"productId\":\"" + coat + "\"}"))
            .andExpect(jsonPath("$.offer.productId").value(dress.toString()))
            .andExpect(jsonPath("$.offer.expiresAt").value(JsonPath.<String>read(first, "$.offer.expiresAt")));
        assertThat(activeLucky(buyer)).isEqualTo(1);
        mvc.perform(post("/api/feed/lucky").with(csrf()).contentType(MediaType.APPLICATION_JSON)
                .content("{\"productId\":\"" + dress + "\"}"))
            .andExpect(status().isUnauthorized());

        addToCart(asBuyer(buyer), dressS, 2);
        quote(asBuyer(buyer), null, false)
            .andExpect(jsonPath("$.discounts[0].kind").value("LUCKY"))
            .andExpect(jsonPath("$.discounts[0].amountUah").value(200))
            .andExpect(jsonPath("$.totalUah").value(3800));
        place(asBuyer(buyer), 3800, null, false).andExpect(status().isCreated());
        assertThat(activeLucky(buyer)).isZero();
    }

    @Test
    void fewSwipesOrABrandSiteOnlyCardGetNoOffer() throws Exception {
        swipes(buyer, 30);
        mvc.perform(post("/api/feed/lucky").with(asBuyer(buyer)).with(csrf())
                .contentType(MediaType.APPLICATION_JSON).content("{\"productId\":\"" + dress + "\"}"))
            .andExpect(jsonPath("$.offer").isEmpty());
        swipes(buyer, 60);
        UUID siteOnly = ua.fulla.CheckoutTestSupport.importedProduct(jdbc, "Gunia", "Сорочка", 1500, null);
        mvc.perform(post("/api/feed/lucky").with(asBuyer(buyer)).with(csrf())
                .contentType(MediaType.APPLICATION_JSON).content("{\"productId\":\"" + siteOnly + "\"}"))
            .andExpect(jsonPath("$.offer").isEmpty());
    }

    // ---------- 6, 7. FULLA+ and bonuses ----------

    @Test
    void plusAndBonusesComeLastAndBonusesAreAtMostThirtyPercent() throws Exception {
        jdbc.sql("INSERT INTO buyer_subscriptions (buyer_id, status) VALUES (:b, 'active')").param("b", buyer)
            .update();
        jdbc.sql("INSERT INTO bonus_ledger (buyer_id, amount_uah, reason) VALUES (:b, 5000, 'cashback')")
            .param("b", buyer).update();
        addToCart(asBuyer(buyer), dressS, 1);
        // 2000 → FULLA+ −5 % = 1900 → bonuses ≤ 30 % = 570 → 1330
        quote(asBuyer(buyer), null, true)
            .andExpect(jsonPath("$.discounts[0].kind").value("PLUS"))
            .andExpect(jsonPath("$.discounts[0].amountUah").value(100))
            .andExpect(jsonPath("$.discounts[1].kind").value("BONUS"))
            .andExpect(jsonPath("$.discounts[1].amountUah").value(570))
            .andExpect(jsonPath("$.bonuses.balanceUah").value(5000))
            .andExpect(jsonPath("$.bonuses.maxUah").value(570))
            .andExpect(jsonPath("$.totalUah").value(1330));
        place(asBuyer(buyer), 1330, null, true).andExpect(status().isCreated());
        assertThat(bonuses.balance(buyer)).isEqualTo(4430);
        mvc.perform(get("/api/buyer/bonuses").with(asBuyer(buyer)))
            .andExpect(jsonPath("$.balanceUah").value(4430))
            .andExpect(jsonPath("$.history[0].reason").value("SPENT"))
            .andExpect(jsonPath("$.history[0].amountUah").value(-570))
            .andExpect(jsonPath("$.history[0].orderNumber").exists());
        mvc.perform(get("/api/buyer/bonuses")).andExpect(status().isUnauthorized());
    }

    @Test
    void cashbackIsCreditedOnDeliveryAndTakenBackWhenTheOrderIsCancelled() throws Exception {
        addToCart(asBuyer(buyer), dressS, 1);
        String placed = place(asBuyer(buyer), 2000, null, false).andExpect(status().isCreated())
            .andReturn().getResponse().getContentAsString();
        String number = JsonPath.read(placed, "$.orderNumber");
        UUID orderId = jdbc.sql("SELECT id FROM orders WHERE number = :n").param("n", number).query(UUID.class)
            .single();
        UUID part = jdbc.sql("SELECT id FROM brand_orders WHERE order_id = :o").param("o", orderId)
            .query(UUID.class).single();
        orders.confirm(lileya, part);
        orders.ship(lileya, part, "20450000000001");
        assertThat(bonuses.balance(buyer)).isZero();
        orders.deliver(lileya, part);
        assertThat(bonuses.balance(buyer)).isEqualTo(60); // 3 % of 2000

        bonuses.orderCancelled(buyer, orderId);
        assertThat(bonuses.balance(buyer)).isZero();
        bonuses.orderCancelled(buyer, orderId); // again: nothing more moves
        assertThat(jdbc.sql("SELECT count(*) FROM bonus_ledger WHERE order_id = :o").param("o", orderId)
            .query(Integer.class).single()).isEqualTo(2);
    }

    @Test
    void spentBonusesComeBackWhenTheBrandCancelsTheOrder() throws Exception {
        jdbc.sql("INSERT INTO bonus_ledger (buyer_id, amount_uah, reason) VALUES (:b, 1000, 'cashback')")
            .param("b", buyer).update();
        addToCart(asBuyer(buyer), dressS, 1);
        place(asBuyer(buyer), 1400, null, true).andExpect(status().isCreated()); // 600 bonuses
        assertThat(bonuses.balance(buyer)).isEqualTo(400);
        UUID part = jdbc.sql("SELECT bo.id FROM brand_orders bo JOIN orders o ON o.id = bo.order_id"
            + " WHERE o.buyer_id = :b").param("b", buyer).query(UUID.class).single();
        orders.cancel(lileya, part, "Немає тканини");
        assertThat(bonuses.balance(buyer)).isEqualTo(1000);
    }

    // ---------- 4. «Вподобане подешевшало» ----------

    @Test
    void aFavouriteThatGotCheaperIsAPriceDrop() throws Exception {
        mvc.perform(post("/api/me/favorites").with(asBuyer(buyer)).with(csrf())
                .contentType(MediaType.APPLICATION_JSON).content("{\"productIds\":[\"" + dress + "\"]}"))
            .andExpect(status().isOk());
        mvc.perform(get("/api/buyer/favorites/price-drops").with(asBuyer(buyer)))
            .andExpect(jsonPath("$.items").isEmpty());
        jdbc.sql("UPDATE products SET price_uah = 1700, old_price_uah = 2000 WHERE id = :id").param("id", dress)
            .update();
        mvc.perform(get("/api/buyer/favorites/price-drops").with(asBuyer(buyer)))
            .andExpect(jsonPath("$.items[0].productId").value(dress.toString()))
            .andExpect(jsonPath("$.items[0].priceAtLikeUah").value(2000))
            .andExpect(jsonPath("$.items[0].priceUah").value(1700))
            .andExpect(jsonPath("$.items[0].dropUah").value(300));
        mvc.perform(get("/api/buyer/favorites/price-drops")).andExpect(status().isUnauthorized());
    }

    // ---------- helpers ----------

    private void sale(UUID product, int oldPrice, String endsAtSql) {
        jdbc.sql("UPDATE products SET old_price_uah = :old, sale_ends_at = " + (endsAtSql == null ? "NULL" : endsAtSql)
                + " WHERE id = :id")
            .param("old", oldPrice).param("id", product).update();
    }

    private void swipes(UUID who, int count) {
        for (int i = 0; i < count; i++) {
            UUID card = publishedProduct(jdbc, lileya, "Свайп " + i, 1000, null);
            jdbc.sql("INSERT INTO buyer_swipes (buyer_id, product_id, swiped_at) VALUES (:b, :p, clock_timestamp())")
                .param("b", who).param("p", card).update();
        }
    }

    private int activeLucky(UUID who) {
        return jdbc.sql("SELECT count(*) FROM lucky_offers WHERE buyer_id = :b AND used_at IS NULL"
            + " AND expires_at > now()").param("b", who).query(Integer.class).single();
    }

    private void addToCart(RequestPostProcessor who, UUID variantId, int quantity) throws Exception {
        mvc.perform(post("/api/cart/items").with(who).with(csrf()).contentType(MediaType.APPLICATION_JSON)
                .content("{\"variantId\":\"" + variantId + "\",\"quantity\":" + quantity + "}"))
            .andExpect(status().isOk());
    }

    private ResultActions quote(RequestPostProcessor who, String code, boolean useBonuses) throws Exception {
        return mvc.perform(post("/api/checkout/quote").with(who).with(csrf()).contentType(MediaType.APPLICATION_JSON)
            .content("{\"promoCode\":" + (code == null ? "null" : "\"" + code + "\"") + ",\"useBonuses\":"
                + useBonuses + "}"));
    }

    private ResultActions promo(RequestPostProcessor who, String code) throws Exception {
        return mvc.perform(post("/api/checkout/promo").with(who).with(csrf()).contentType(MediaType.APPLICATION_JSON)
            .content("{\"code\":\"" + code + "\"}"));
    }

    private ResultActions place(RequestPostProcessor who, int expectedTotal, String code, boolean useBonuses)
            throws Exception {
        return mvc.perform(post("/api/checkout/orders").with(who).with(csrf())
            .contentType(MediaType.APPLICATION_JSON)
            .content("""
                {"firstName":"Софія","lastName":"Шевченко","phone":"067 123 45 67","email":"%s@example.com",
                 "deliveryMethod":"NP_WAREHOUSE","cityRef":"mock-kyiv","cityName":"Київ",
                 "warehouseRef":"mock-kyiv-w1","warehouseName":"Відділення №1",
                 "paymentMethod":"COD","expectedTotalUah":%d,"acceptTerms":true,
                 "promoCode":%s,"useBonuses":%s}
                """.formatted(UUID.randomUUID(), expectedTotal, code == null ? "null" : "\"" + code + "\"",
                useBonuses)));
    }
}
