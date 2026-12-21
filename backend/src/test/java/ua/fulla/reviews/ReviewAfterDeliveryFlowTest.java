package ua.fulla.reviews;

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
import java.util.UUID;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.http.MediaType;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.ResultActions;

/**
 * The whole way through the real endpoints: a buyer orders, the brand confirms, ships and marks
 * it «Отримано» (DELIVERED) in its cabinet; only then «Мої замовлення» offers «Залишити відгук»
 * (GET /api/me/reviewable) and the review is «Покупка підтверджена» on the product's card.
 */
@SpringBootTest(properties = {
    "fulla.checkout.enabled=true",
    "fulla.payments.provider=fake",
    "fulla.checkout.max-orders-per-minute=1000",
})
@AutoConfigureMockMvc
@AutoConfigureEmbeddedDatabase(provider = ZONKY)
class ReviewAfterDeliveryFlowTest {

    @Autowired
    MockMvc mvc;

    @Autowired
    JdbcClient jdbc;

    @Test
    void aBuyerReviewsOnlyAfterTheBrandMarksTheOrderDelivered() throws Exception {
        UUID lileya = brand(jdbc, "Lileya");
        UUID dress = publishedProduct(jdbc, lileya, "Сукня", 2400, null);
        UUID dressM = variant(jdbc, dress, "M", 5);
        UUID buyer = buyer(jdbc);

        mvc.perform(post("/api/cart/items").with(asBuyer(buyer)).with(csrf()).contentType(MediaType.APPLICATION_JSON)
                .content("{\"variantId\":\"" + dressM + "\",\"quantity\":1}"))
            .andExpect(status().isOk());
        mvc.perform(post("/api/checkout/orders").with(asBuyer(buyer)).with(csrf())
                .contentType(MediaType.APPLICATION_JSON)
                .content("""
                    {"firstName":"Софія","lastName":"Шевченко","phone":"067 123 45 67","email":"sofia@example.com",
                     "deliveryMethod":"NP_WAREHOUSE","cityRef":"mock-kyiv","cityName":"Київ",
                     "warehouseRef":"mock-kyiv-w1","warehouseName":"Відділення №1",
                     "paymentMethod":"COD","expectedTotalUah":2400,"acceptTerms":true}
                    """))
            .andExpect(status().isCreated());
        String brandOrder = JsonPath.read(mvc.perform(get("/api/brand/orders").with(asBrand(lileya)))
            .andReturn().getResponse().getContentAsString(), "$.orders[0].id");

        // Ordered, confirmed, shipped: nothing to review, and a review is refused.
        mvc.perform(get("/api/me/reviewable").with(asBuyer(buyer))).andExpect(jsonPath("$.toReview").isEmpty());
        write(buyer, dress).andExpect(status().isForbidden())
            .andExpect(jsonPath("$.error.code").value("REVIEW_NOT_PURCHASED"));
        mvc.perform(post("/api/brand/orders/{id}/confirm", brandOrder).with(asBrand(lileya)).with(csrf()))
            .andExpect(jsonPath("$.status").value("CONFIRMED"));
        mvc.perform(post("/api/brand/orders/{id}/ship", brandOrder).with(asBrand(lileya)).with(csrf())
                .contentType(MediaType.APPLICATION_JSON).content("{\"ttn\":\"20450000000000\"}"))
            .andExpect(jsonPath("$.status").value("SHIPPED"));
        write(buyer, dress).andExpect(status().isForbidden());

        // «Отримано» in the brand's cabinet: now «Залишити відгук».
        mvc.perform(post("/api/brand/orders/{id}/deliver", brandOrder).with(asBrand(lileya)).with(csrf()))
            .andExpect(jsonPath("$.status").value("DELIVERED"));
        mvc.perform(get("/api/me/reviewable").with(asBuyer(buyer)))
            .andExpect(jsonPath("$.toReview.length()").value(1))
            .andExpect(jsonPath("$.toReview[0].productId").value(dress.toString()))
            .andExpect(jsonPath("$.toReview[0].productName").value("Сукня"))
            .andExpect(jsonPath("$.toReview[0].sizeLabel").value("M"));

        write(buyer, dress).andExpect(status().isOk())
            .andExpect(jsonPath("$.verifiedPurchase").value(true))
            .andExpect(jsonPath("$.sizeLabel").value("M"));
        mvc.perform(get("/api/me/reviewable").with(asBuyer(buyer)))
            .andExpect(jsonPath("$.toReview").isEmpty())
            .andExpect(jsonPath("$.reviewed[0].rating").value(4));

        // The card: «Покупка підтверджена», «Розмір: M», nothing of the order.
        String body = mvc.perform(get("/api/products/" + dress + "/reviews"))
            .andExpect(jsonPath("$.summary.count").value(1))
            .andExpect(jsonPath("$.items[0].verifiedPurchase").value(true))
            .andExpect(jsonPath("$.items[0].sizeLabel").value("M"))
            .andReturn().getResponse().getContentAsString();
        assertThat(body).doesNotContain("Шевченко", "sofia@example.com", "+380", "FUL-", "Відділення");
    }

    private ResultActions write(UUID buyer, UUID product) throws Exception {
        return mvc.perform(put("/api/products/" + product + "/reviews/mine").with(asBuyer(buyer)).with(csrf())
            .contentType(MediaType.APPLICATION_JSON)
            .content("{\"rating\":4,\"text\":\"Сіла добре\",\"fit\":\"TRUE_TO_SIZE\"}"));
    }
}
