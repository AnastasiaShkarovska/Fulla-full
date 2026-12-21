package ua.fulla.orders;

import static io.zonky.test.db.AutoConfigureEmbeddedDatabase.DatabaseProvider.ZONKY;
import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.csrf;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.patch;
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
 * «Пошиття під мірки»: the brand's settings, the «Під мірки» line on the card, the measurements
 * and their ranges, the price with the surcharge, the item in the brand's order (and nobody
 * else's), and «Мої мірки» in the buyer's profile.
 */
@SpringBootTest(properties = {
    "fulla.checkout.enabled=true",
    "fulla.payments.provider=fake",
    "fulla.checkout.max-orders-per-minute=1000",
})
@AutoConfigureMockMvc
@AutoConfigureEmbeddedDatabase(provider = ZONKY)
class CustomTailoringTest {

    static final String ON = """
        {"enabled":true,"surchargeUah":500,"leadTimeMinDays":7,"leadTimeMaxDays":14,
         "requiredMeasurements":["hips","waist","inseam"]}
        """;
    static final String MEASURED = """
        "measurements":{"waist":68,"hips":94.5,"inseam":78},"measurementComment":"  Трохи вільніше в стегнах  "
        """;

    @Autowired
    MockMvc mvc;

    @Autowired
    JdbcClient jdbc;

    UUID lileya;
    UUID bevza;
    UUID trousers;
    UUID trousersM;
    UUID buyer;

    @BeforeEach
    void catalogue() {
        lileya = brand(jdbc, "Lileya");
        bevza = brand(jdbc, "Bevza");
        trousers = publishedProduct(jdbc, lileya, "Штани", 2400, null);
        trousersM = variant(jdbc, trousers, "M", 3);
        buyer = buyer(jdbc);
    }

    @Test
    void theBrandSetsItUpOnlyOnItsOwnCardAndTheCardOffersIt() throws Exception {
        mvc.perform(get("/api/brand/products/{id}/tailoring", trousers).with(asBrand(lileya)))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.enabled").value(false))
            .andExpect(jsonPath("$.requiredMeasurements.length()").value(0));
        // off: no «Під мірки» on the card
        mvc.perform(get("/api/products/{id}/variants", trousers))
            .andExpect(jsonPath("$.tailoring").doesNotExist());

        // another brand's card looks unknown
        settings(asBrand(bevza), ON).andExpect(status().isNotFound());
        mvc.perform(get("/api/brand/products/{id}/tailoring", trousers).with(asBrand(bevza)))
            .andExpect(status().isNotFound());

        // on without the days and measurements → every field named
        settings(asBrand(lileya), "{\"enabled\":true,\"surchargeUah\":-1,\"requiredMeasurements\":[\"neck\"]}")
            .andExpect(status().isBadRequest())
            .andExpect(jsonPath("$.error.code").value("TAILORING_INVALID"))
            .andExpect(jsonPath("$.error.fields.surchargeUah").value("TAILORING_INVALID"))
            .andExpect(jsonPath("$.error.fields.leadTimeMinDays").value("TAILORING_INVALID"))
            .andExpect(jsonPath("$.error.fields.leadTimeMaxDays").value("TAILORING_INVALID"))
            .andExpect(jsonPath("$.error.fields.requiredMeasurements").value("TAILORING_INVALID"));
        settings(asBrand(lileya), """
            {"enabled":true,"surchargeUah":0,"leadTimeMinDays":10,"leadTimeMaxDays":5,"requiredMeasurements":["waist"]}
            """).andExpect(jsonPath("$.error.fields.leadTimeMaxDays").value("TAILORING_INVALID"));

        // stored in the list's order, whatever order the brand ticked them in
        settings(asBrand(lileya), ON)
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.requiredMeasurements[0]").value("waist"))
            .andExpect(jsonPath("$.requiredMeasurements[1]").value("hips"))
            .andExpect(jsonPath("$.requiredMeasurements[2]").value("inseam"));

        String variants = mvc.perform(get("/api/products/{id}/variants", trousers))
            .andExpect(jsonPath("$.tailoring.surchargeUah").value(500))
            .andExpect(jsonPath("$.tailoring.leadTimeMinDays").value(7))
            .andExpect(jsonPath("$.tailoring.leadTimeMaxDays").value(14))
            .andExpect(jsonPath("$.tailoring.requiredMeasurements.length()").value(3))
            // «Під мірки» is not one of the sizes
            .andExpect(jsonPath("$.variants.length()").value(1))
            .andExpect(jsonPath("$.variants[0].size").value("M"))
            .andReturn().getResponse().getContentAsString();
        UUID tailor = UUID.fromString(JsonPath.read(variants, "$.tailoring.variantId"));
        assertThat(tailor).isNotEqualTo(trousersM);
        // the cabinet's stock list does not show it either
        mvc.perform(get("/api/brand/products/{id}/variants", trousers).with(asBrand(lileya)))
            .andExpect(jsonPath("$.variants.length()").value(1));
        // the same line every time
        mvc.perform(get("/api/products/{id}/variants", trousers))
            .andExpect(jsonPath("$.tailoring.variantId").value(tailor.toString()));
    }

    @Test
    void measurementsAreRequiredAndCheckedAgainstTheirRanges() throws Exception {
        UUID tailor = tailorLine();
        // nothing given: every required measurement named
        add(asBuyer(buyer), "{\"variantId\":\"" + tailor + "\",\"quantity\":1}")
            .andExpect(status().isBadRequest())
            .andExpect(jsonPath("$.error.code").value("MEASUREMENTS_INVALID"))
            .andExpect(jsonPath("$.error.fields['measurements.waist']").value("MEASUREMENTS_INVALID"))
            .andExpect(jsonPath("$.error.fields['measurements.hips']").value("MEASUREMENTS_INVALID"))
            .andExpect(jsonPath("$.error.fields['measurements.inseam']").value("MEASUREMENTS_INVALID"));
        // out of range (waist 50–150, inseam 50–100), an unknown key, a long comment
        add(asBuyer(buyer), """
            {"variantId":"%s","quantity":1,"measurements":{"waist":49,"hips":94,"inseam":101,"neck":40},
             "measurementComment":"%s"}
            """.formatted(tailor, "x".repeat(501)))
            .andExpect(status().isBadRequest())
            .andExpect(jsonPath("$.error.fields['measurements.waist']").exists())
            .andExpect(jsonPath("$.error.fields['measurements.hips']").doesNotExist())
            .andExpect(jsonPath("$.error.fields['measurements.inseam']").exists())
            .andExpect(jsonPath("$.error.fields['measurements.neck']").exists())
            .andExpect(jsonPath("$.error.fields.measurementComment").exists());
        // the edges are in range; half a centimetre is fine, a third is not
        add(asBuyer(buyer), """
            {"variantId":"%s","quantity":1,"measurements":{"waist":50,"hips":170,"inseam":77.3}}
            """.formatted(tailor))
            .andExpect(jsonPath("$.error.fields['measurements.inseam']").exists());
        // measurements on an ordinary size are refused
        add(asBuyer(buyer), "{\"variantId\":\"" + trousersM + "\",\"quantity\":1," + MEASURED + "}")
            .andExpect(status().isBadRequest())
            .andExpect(jsonPath("$.error.code").value("MEASUREMENTS_INVALID"));
    }

    @Test
    void theLineCostsThePriceAndTheSurchargeAndTheBrandSeesTheMeasurements() throws Exception {
        UUID tailor = tailorLine();
        add(asBuyer(buyer), "{\"variantId\":\"" + trousersM + "\",\"quantity\":1}").andExpect(status().isOk());
        add(asBuyer(buyer), "{\"variantId\":\"" + tailor + "\",\"quantity\":1," + MEASURED + "}")
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.totalUah").value(2400 + 2900))
            .andExpect(jsonPath("$.groups[0].items[1].tailored").value(true))
            .andExpect(jsonPath("$.groups[0].items[1].size").value("Під мірки"))
            .andExpect(jsonPath("$.groups[0].items[1].priceUah").value(2900))
            .andExpect(jsonPath("$.groups[0].items[1].measurements.waist").value(68))
            .andExpect(jsonPath("$.groups[0].items[1].measurements.hips").value(94.5))
            .andExpect(jsonPath("$.groups[0].items[1].measurementComment").value("Трохи вільніше в стегнах"))
            .andExpect(jsonPath("$.groups[0].items[1].leadTimeMinDays").value(7))
            .andExpect(jsonPath("$.groups[0].items[1].requiredMeasurements.length()").value(3))
            .andExpect(jsonPath("$.groups[0].items[0].tailored").value(false))
            .andExpect(jsonPath("$.groups[0].items[0].measurements").doesNotExist());

        // «Змінити»: new measurements replace the old ones
        mvc.perform(patch("/api/cart/items/{v}", tailor).with(asBuyer(buyer)).with(csrf())
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"quantity\":1,\"measurements\":{\"waist\":70,\"hips\":96,\"inseam\":79}}"))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.groups[0].items[1].measurements.waist").value(70))
            .andExpect(jsonPath("$.groups[0].items[1].measurementComment").doesNotExist());

        String placed = place(asBuyer(buyer), 2400 + 2900)
            .andExpect(status().isCreated())
            .andReturn().getResponse().getContentAsString();
        String number = JsonPath.read(placed, "$.orderNumber");
        mvc.perform(get("/api/me/orders/{n}", number).with(asBuyer(buyer)))
            .andExpect(jsonPath("$.brandOrders[0].subtotalUah").value(5300))
            .andExpect(jsonPath("$.brandOrders[0].items[?(@.tailored == true)].measurements.waist").value(70));

        String list = mvc.perform(get("/api/brand/orders").with(asBrand(lileya)))
            .andReturn().getResponse().getContentAsString();
        String id = JsonPath.read(list, "$.orders[0].id");
        mvc.perform(get("/api/brand/orders/{id}", id).with(asBrand(lileya)))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.items[?(@.tailored == true)].size").value("Під мірки"))
            .andExpect(jsonPath("$.items[?(@.tailored == true)].priceUah").value(2900))
            .andExpect(jsonPath("$.items[?(@.tailored == true)].measurements.hips").value(96))
            .andExpect(jsonPath("$.items[?(@.tailored == true)].measurements.inseam").value(79))
            .andExpect(jsonPath("$.items[?(@.tailored == true)].leadTimeMaxDays").value(14))
            .andExpect(jsonPath("$.items[?(@.tailored == false)].measurements").isEmpty());
        // another brand never sees it
        mvc.perform(get("/api/brand/orders/{id}", id).with(asBrand(bevza))).andExpect(status().isNotFound());
        // nor another buyer
        mvc.perform(get("/api/me/orders/{n}", number).with(asBuyer(buyer(jdbc)))).andExpect(status().isNotFound());
        // the measurements stay as ordered when the brand changes its settings
        assertThat(jdbc.sql("SELECT measurements->>'waist' FROM order_items WHERE variant_id = :v")
            .param("v", tailor).query(String.class).single()).isEqualTo("70");
    }

    @Test
    void aLineWhoseTailoringWasTurnedOffIsNotOrdered() throws Exception {
        UUID tailor = tailorLine();
        add(asBuyer(buyer), "{\"variantId\":\"" + tailor + "\",\"quantity\":1," + MEASURED + "}");
        settings(asBrand(lileya), ON.replace("\"enabled\":true", "\"enabled\":false")).andExpect(status().isOk());
        mvc.perform(get("/api/cart").with(asBuyer(buyer)))
            .andExpect(jsonPath("$.groups[0].items[0].available").value(false))
            .andExpect(jsonPath("$.groups[0].items[0].unavailableReason").value("TAILORING_OFF"))
            .andExpect(jsonPath("$.readyForCheckout").value(false));
        // on again, but now also «Зріст»: the old measurements lack it
        settings(asBrand(lileya), ON.replace("[\"hips\"", "[\"height\",\"hips\"")).andExpect(status().isOk());
        mvc.perform(get("/api/cart").with(asBuyer(buyer)))
            .andExpect(jsonPath("$.groups[0].items[0].unavailableReason").value("MEASUREMENTS_REQUIRED"));
        place(asBuyer(buyer), 2900).andExpect(status().isConflict())
            .andExpect(jsonPath("$.error.code").value("CART_EMPTY"));
    }

    @Test
    void myMeasurementsAreTheBuyersOwn() throws Exception {
        mvc.perform(get("/api/me/measurements").with(asBuyer(buyer)))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.measurements").isEmpty())
            .andExpect(jsonPath("$.updatedAt").doesNotExist());
        mvc.perform(put("/api/me/measurements").with(asBuyer(buyer)).with(csrf())
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"measurements\":{\"chest\":88,\"waist\":68,\"height\":300}}"))
            .andExpect(status().isBadRequest())
            .andExpect(jsonPath("$.error.fields['measurements.height']").value("MEASUREMENTS_INVALID"));
        mvc.perform(put("/api/me/measurements").with(asBuyer(buyer)).with(csrf())
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"measurements\":{\"waist\":68,\"chest\":88}}"))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.measurements.chest").value(88))
            .andExpect(jsonPath("$.updatedAt").exists());
        // the list's order: chest before waist
        String body = mvc.perform(get("/api/me/measurements").with(asBuyer(buyer)))
            .andReturn().getResponse().getContentAsString();
        assertThat(body.indexOf("chest")).isLessThan(body.indexOf("waist"));

        // another buyer has none; a guest and a brand can't ask
        mvc.perform(get("/api/me/measurements").with(asBuyer(buyer(jdbc))))
            .andExpect(jsonPath("$.measurements").isEmpty());
        mvc.perform(get("/api/me/measurements")).andExpect(status().isUnauthorized());
        mvc.perform(get("/api/me/measurements").with(asBrand(lileya))).andExpect(status().isForbidden());

        mvc.perform(delete("/api/me/measurements").with(asBuyer(buyer)).with(csrf()))
            .andExpect(status().isNoContent());
        mvc.perform(get("/api/me/measurements").with(asBuyer(buyer)))
            .andExpect(jsonPath("$.measurements").isEmpty());
        assertThat(jdbc.sql("SELECT count(*) FROM buyer_measurements").query(Integer.class).single()).isZero();
    }

    private UUID tailorLine() throws Exception {
        settings(asBrand(lileya), ON).andExpect(status().isOk());
        String variants = mvc.perform(get("/api/products/{id}/variants", trousers))
            .andReturn().getResponse().getContentAsString();
        return UUID.fromString(JsonPath.read(variants, "$.tailoring.variantId"));
    }

    private ResultActions settings(RequestPostProcessor who, String body) throws Exception {
        return mvc.perform(put("/api/brand/products/{id}/tailoring", trousers).with(who).with(csrf())
            .contentType(MediaType.APPLICATION_JSON).content(body));
    }

    private ResultActions add(RequestPostProcessor who, String body) throws Exception {
        return mvc.perform(post("/api/cart/items").with(who).with(csrf())
            .contentType(MediaType.APPLICATION_JSON).content(body));
    }

    private ResultActions place(RequestPostProcessor who, int expectedTotal) throws Exception {
        return mvc.perform(post("/api/checkout/orders").with(who).with(csrf())
            .contentType(MediaType.APPLICATION_JSON)
            .content("""
                {"firstName":"Софія","lastName":"Шевченко","phone":"067 123 45 67","email":"sofia@example.com",
                 "deliveryMethod":"NP_WAREHOUSE","cityRef":"mock-kyiv","cityName":"Київ",
                 "warehouseRef":"mock-kyiv-w1","warehouseName":"Відділення №1",
                 "paymentMethod":"COD","expectedTotalUah":%d,"acceptTerms":true}
                """.formatted(expectedTotal)));
    }
}
