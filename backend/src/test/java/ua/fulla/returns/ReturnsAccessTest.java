package ua.fulla.returns;

import static io.zonky.test.db.AutoConfigureEmbeddedDatabase.DatabaseProvider.ZONKY;
import static org.assertj.core.api.Assertions.assertThat;
import static org.hamcrest.Matchers.hasSize;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.csrf;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.multipart;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.request;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;
import static ua.fulla.CheckoutTestSupport.asBrand;
import static ua.fulla.CheckoutTestSupport.asBuyer;
import static ua.fulla.CheckoutTestSupport.brand;
import static ua.fulla.CheckoutTestSupport.buyer;
import static ua.fulla.CheckoutTestSupport.publishedProduct;
import static ua.fulla.CheckoutTestSupport.variant;
import static ua.fulla.ReturnsTestSupport.PNG;
import static ua.fulla.ReturnsTestSupport.admin;
import static ua.fulla.ReturnsTestSupport.asAdmin;
import static ua.fulla.ReturnsTestSupport.delivered;

import com.jayway.jsonpath.JsonPath;
import io.zonky.test.db.AutoConfigureEmbeddedDatabase;
import java.nio.charset.StandardCharsets;
import java.util.List;
import java.util.UUID;
import java.util.stream.Stream;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.Arguments;
import org.junit.jupiter.params.provider.MethodSource;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.http.HttpMethod;
import org.springframework.http.MediaType;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.mock.web.MockMultipartFile;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.request.MockHttpServletRequestBuilder;
import ua.fulla.ReturnsTestSupport;
import ua.fulla.ReturnsTestSupport.Bought;
import ua.fulla.ReturnsTestSupport.Delivered;

/**
 * IDOR and role separation of the returns API (ADR-0034): every endpoint of the buyer answers
 * 404 to another buyer, every endpoint of the brand answers 404 to another brand, and nothing
 * changes; a wrong account type gets 403, nobody 401; the administrator sees every request.
 */
@SpringBootTest(properties = {
    "fulla.checkout.enabled=true",
    "fulla.payments.provider=fake",
    "fulla.returns.max-requests-per-minute=50",
})
@AutoConfigureMockMvc
@AutoConfigureEmbeddedDatabase(provider = ZONKY)
class ReturnsAccessTest {

    static final String TTN = "{\"ttn\":\"20450000123456\"}";

    @Autowired
    MockMvc mvc;

    @Autowired
    JdbcClient jdbc;

    UUID lileya;
    UUID bevza;
    UUID sofia;
    UUID maksym;
    UUID adminId;
    Delivered order;
    UUID returnId;
    UUID photoId;

    @BeforeEach
    void setUp() throws Exception {
        lileya = brand(jdbc, "Lileya");
        bevza = brand(jdbc, "Bevza");
        sofia = buyer(jdbc);
        maksym = buyer(jdbc);
        adminId = admin(jdbc);
        UUID dress = publishedProduct(jdbc, lileya, "Сукня", 2400, null);
        UUID dressS = variant(jdbc, dress, "S", 5);
        order = delivered(jdbc, sofia, lileya, "card", 1, new Bought(dress, dressS, "Сукня", "S", 2400, 2));
        String json = "{\"brandOrderId\":\"" + order.brandOrderId() + "\",\"type\":\"RETURN\",\"reason\":\"DEFECT\","
            + "\"items\":[{\"orderItemId\":\"" + order.itemIds().get(0) + "\",\"quantity\":1}]}";
        String body = mvc.perform(multipart("/api/returns")
                .file(new MockMultipartFile("request", "", MediaType.APPLICATION_JSON_VALUE,
                    json.getBytes(StandardCharsets.UTF_8)))
                .file(new MockMultipartFile("photos", "p.png", "image/png", PNG))
                .with(asBuyer(sofia)).with(csrf()))
            .andExpect(status().isCreated()).andReturn().getResponse().getContentAsString();
        returnId = UUID.fromString(JsonPath.read(body, "$.id"));
        String photo = JsonPath.read(body, "$.photos[0]");
        photoId = UUID.fromString(photo.substring(photo.lastIndexOf('/') + 1));
    }

    /** Every endpoint of the buyer that names a request or a brand order. */
    static Stream<Arguments> buyerEndpoints() {
        return Stream.of(
            Arguments.of("GET", "/api/returns/{id}", null),
            Arguments.of("POST", "/api/returns/{id}/cancel", null),
            Arguments.of("POST", "/api/returns/{id}/ship-back", TTN),
            Arguments.of("POST", "/api/returns/{id}/dispute", "{\"comment\":\"x\"}"),
            Arguments.of("POST", "/api/returns/{id}/close", null),
            Arguments.of("GET", "/api/returns/{id}/photos/{photo}", null),
            Arguments.of("GET", "/api/returns/options?brandOrderId={bo}", null),
            Arguments.of("POST", "/api/returns", "{\"brandOrderId\":\"{bo}\",\"type\":\"RETURN\","
                + "\"reason\":\"DISLIKED\",\"items\":[{\"orderItemId\":\"{item}\",\"quantity\":1}]}"));
    }

    /** Every endpoint of the brand that names a request. */
    static Stream<Arguments> brandEndpoints() {
        return Stream.of(
            Arguments.of("GET", "/api/cabinet/returns/{id}", null),
            Arguments.of("POST", "/api/cabinet/returns/{id}/approve", null),
            Arguments.of("POST", "/api/cabinet/returns/{id}/reject", "{\"reason\":\"Ні\"}"),
            Arguments.of("POST", "/api/cabinet/returns/{id}/receive", null),
            Arguments.of("POST", "/api/cabinet/returns/{id}/retry-refund", null),
            Arguments.of("POST", "/api/cabinet/returns/{id}/mark-refunded", null),
            Arguments.of("POST", "/api/cabinet/returns/{id}/ship-exchange", TTN),
            Arguments.of("GET", "/api/cabinet/returns/{id}/photos/{photo}", null));
    }

    /** Every endpoint of the administrator. */
    static Stream<Arguments> adminEndpoints() {
        return Stream.of(
            Arguments.of("GET", "/api/admin/returns", null),
            Arguments.of("GET", "/api/admin/returns/{id}", null),
            Arguments.of("POST", "/api/admin/returns/{id}/resolve", "{\"decision\":\"APPROVE\"}"),
            Arguments.of("GET", "/api/admin/returns/{id}/photos/{photo}", null));
    }

    @ParameterizedTest(name = "{0} {1}")
    @MethodSource("buyerEndpoints")
    void anotherBuyerGets404AndChangesNothing(String method, String path, String body) throws Exception {
        mvc.perform(call(method, path, body).with(asBuyer(maksym)))
            .andExpect(status().isNotFound())
            .andExpect(jsonPath("$.error.code").value("NOT_FOUND"));
        assertUnchanged();
    }

    @ParameterizedTest(name = "{0} {1}")
    @MethodSource("brandEndpoints")
    void anotherBrandGets404AndChangesNothing(String method, String path, String body) throws Exception {
        mvc.perform(call(method, path, body).with(asBrand(bevza)))
            .andExpect(status().isNotFound())
            .andExpect(jsonPath("$.error.code").value("NOT_FOUND"));
        assertUnchanged();
    }

    @ParameterizedTest(name = "{0} {1}")
    @MethodSource("brandEndpoints")
    void theBuyerCantUseTheBrandsEndpoints(String method, String path, String body) throws Exception {
        mvc.perform(call(method, path, body).with(asBuyer(sofia))).andExpect(status().isForbidden())
            .andExpect(jsonPath("$.error.code").value("FORBIDDEN"));
        mvc.perform(call(method, path, body).with(asAdmin(adminId))).andExpect(status().isForbidden());
        mvc.perform(call(method, path, body)).andExpect(status().isUnauthorized());
        assertUnchanged();
    }

    @ParameterizedTest(name = "{0} {1}")
    @MethodSource("buyerEndpoints")
    void theBrandCantUseTheBuyersEndpoints(String method, String path, String body) throws Exception {
        mvc.perform(call(method, path, body).with(asBrand(lileya))).andExpect(status().isForbidden());
        mvc.perform(call(method, path, body).with(asAdmin(adminId))).andExpect(status().isForbidden());
        mvc.perform(call(method, path, body)).andExpect(status().isUnauthorized());
        assertUnchanged();
    }

    @ParameterizedTest(name = "{0} {1}")
    @MethodSource("adminEndpoints")
    void onlyTheAdministratorUsesTheAdminEndpoints(String method, String path, String body) throws Exception {
        mvc.perform(call(method, path, body).with(asBuyer(sofia))).andExpect(status().isForbidden());
        mvc.perform(call(method, path, body).with(asBrand(lileya))).andExpect(status().isForbidden());
        mvc.perform(call(method, path, body)).andExpect(status().isUnauthorized());
        assertUnchanged();
    }

    @Test
    void theOwnersAndTheAdministratorSeeTheRequest() throws Exception {
        mvc.perform(get("/api/returns/" + returnId).with(asBuyer(sofia))).andExpect(status().isOk());
        mvc.perform(get("/api/cabinet/returns/" + returnId).with(asBrand(lileya))).andExpect(status().isOk());
        mvc.perform(get("/api/admin/returns/" + returnId).with(asAdmin(adminId))).andExpect(status().isOk());
        mvc.perform(get("/api/admin/returns/" + UUID.randomUUID()).with(asAdmin(adminId)))
            .andExpect(status().isNotFound());
    }

    @Test
    void listsShowOnlyOwnRequests() throws Exception {
        mvc.perform(get("/api/returns").with(asBuyer(maksym))).andExpect(status().isOk())
            .andExpect(jsonPath("$", hasSize(0)));
        mvc.perform(get("/api/cabinet/returns").with(asBrand(bevza))).andExpect(status().isOk())
            .andExpect(jsonPath("$", hasSize(0)));
        mvc.perform(get("/api/returns").with(asBuyer(sofia))).andExpect(jsonPath("$", hasSize(1)));
        // The orders a request can still be made for: the buyer's own only.
        mvc.perform(get("/api/returns/eligible").with(asBuyer(maksym))).andExpect(status().isOk())
            .andExpect(jsonPath("$", hasSize(0)));
        mvc.perform(get("/api/cabinet/returns").with(asBrand(lileya))).andExpect(jsonPath("$", hasSize(1)));
        mvc.perform(get("/api/admin/returns").with(asAdmin(adminId)))
            .andExpect(jsonPath("$[?(@.id == '" + returnId + "')]").exists());
    }

    @Test
    void aPhotoIsServedOnlyWithItsOwnRequest() throws Exception {
        // Maksym's own request, but Sofia's photo ID.
        UUID dress = publishedProduct(jdbc, lileya, "Сорочка", 1500, null);
        Delivered his = delivered(jdbc, maksym, lileya, "card", 1,
            new Bought(dress, variant(jdbc, dress, "M", 3), "Сорочка", "M", 1500, 1));
        String body = mvc.perform(post("/api/returns").with(asBuyer(maksym)).with(csrf())
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"brandOrderId\":\"" + his.brandOrderId() + "\",\"type\":\"RETURN\",\"reason\":\"DISLIKED\","
                    + "\"items\":[{\"orderItemId\":\"" + his.itemIds().get(0) + "\",\"quantity\":1}]}"))
            .andExpect(status().isCreated()).andReturn().getResponse().getContentAsString();
        String hisId = JsonPath.read(body, "$.id");
        mvc.perform(get("/api/returns/" + hisId + "/photos/" + photoId).with(asBuyer(maksym)))
            .andExpect(status().isNotFound());
        mvc.perform(get("/api/images/" + photoId)).andExpect(status().isNotFound());
    }

    @Test
    void theReturnSettingsAreTheBrandsOwn() throws Exception {
        mvc.perform(put("/api/cabinet/returns/settings").with(asBrand(bevza)).with(csrf())
                .contentType(MediaType.APPLICATION_JSON).content("{\"returnShippingPayer\":\"BUYER\"}"))
            .andExpect(status().isOk());
        mvc.perform(get("/api/cabinet/returns/settings").with(asBrand(lileya)))
            .andExpect(jsonPath("$.returnShippingPayer").value("BRAND_IF_DEFECT"));
        mvc.perform(get("/api/cabinet/returns/settings").with(asBuyer(sofia))).andExpect(status().isForbidden());
        mvc.perform(put("/api/cabinet/returns/settings").with(asBrand(bevza)).with(csrf())
                .contentType(MediaType.APPLICATION_JSON).content("{\"returnShippingPayer\":\"SOMETIMES\"}"))
            .andExpect(status().isBadRequest())
            .andExpect(jsonPath("$.error.fields.returnShippingPayer").value("RETURN_INVALID"));
    }

    @Test
    void writesNeedTheCsrfToken() throws Exception {
        mvc.perform(post("/api/returns/" + returnId + "/cancel").with(asBuyer(sofia)))
            .andExpect(status().isForbidden());
        mvc.perform(post("/api/cabinet/returns/" + returnId + "/approve").with(asBrand(lileya)))
            .andExpect(status().isForbidden());
        assertUnchanged();
    }

    // ---------- helpers ----------

    private MockHttpServletRequestBuilder call(String method, String template, String body) {
        String path = fill(template);
        MockHttpServletRequestBuilder builder = request(HttpMethod.valueOf(method), path);
        if (body != null) {
            builder = builder.contentType(MediaType.APPLICATION_JSON).content(fill(body));
        } else if (!"GET".equals(method)) {
            builder = builder.contentType(MediaType.APPLICATION_JSON).content("{}");
        }
        return method.equals("GET") ? builder : builder.with(csrf());
    }

    private String fill(String template) {
        return template.replace("{id}", returnId.toString()).replace("{photo}", photoId.toString())
            .replace("{bo}", order.brandOrderId().toString()).replace("{item}", order.itemIds().get(0).toString());
    }

    /** Sofia's request is still REQUESTED with its one history row; no other request was made for her order. */
    private void assertUnchanged() {
        assertThat(ReturnsTestSupport.status(jdbc, returnId)).isEqualTo("requested");
        assertThat(jdbc.sql("SELECT count(*) FROM return_status_history WHERE return_id = :id")
            .param("id", returnId).query(Integer.class).single()).isEqualTo(1);
        assertThat(jdbc.sql("SELECT count(*) FROM return_requests WHERE brand_order_id = :bo")
            .param("bo", order.brandOrderId()).query(Integer.class).single()).isEqualTo(1);
        List<String> refunds = jdbc.sql("SELECT result FROM return_refunds WHERE return_id = :id")
            .param("id", returnId).query(String.class).list();
        assertThat(refunds).isEmpty();
    }
}
