package ua.fulla.orders;

import static io.zonky.test.db.AutoConfigureEmbeddedDatabase.DatabaseProvider.ZONKY;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.csrf;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.content;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import io.zonky.test.db.AutoConfigureEmbeddedDatabase;
import java.util.UUID;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.http.MediaType;
import org.springframework.mock.web.MockHttpSession;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.ResultActions;

/** GET and PUT /api/me/delivery-profile: «Дані для доставки» of a logged-in buyer. */
@SpringBootTest(properties = "fulla.auth.max-attempts-per-minute=1000")
@AutoConfigureMockMvc
@AutoConfigureEmbeddedDatabase(provider = ZONKY)
class DeliveryProfileTest {

    static final String WAREHOUSE = """
        {"firstName":" Софія ","lastName":"Шевченко","phone":"067 123 45 67","deliveryMethod":"NP_WAREHOUSE",
         "cityRef":"city-1","cityName":"Київ","warehouseRef":"wh-12","warehouseName":"Відділення №12",
         "address":"ignored"}
        """;

    @Autowired
    MockMvc mvc;

    @Test
    void nothingSavedYetIs204() throws Exception {
        MockHttpSession session = registerBuyer();

        mvc.perform(get("/api/me/delivery-profile").session(session))
            .andExpect(status().isNoContent())
            .andExpect(content().string(""));
    }

    @Test
    void savedNormalizedAndReadBackWithTheContractFieldNames() throws Exception {
        MockHttpSession session = registerBuyer();

        save(session, WAREHOUSE)
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.firstName").value("Софія"))
            .andExpect(jsonPath("$.phone").value("+380671234567"))
            .andExpect(jsonPath("$.deliveryMethod").value("NP_WAREHOUSE"))
            .andExpect(jsonPath("$.address").isEmpty());

        mvc.perform(get("/api/me/delivery-profile").session(session))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.firstName").value("Софія"))
            .andExpect(jsonPath("$.lastName").value("Шевченко"))
            .andExpect(jsonPath("$.phone").value("+380671234567"))
            .andExpect(jsonPath("$.deliveryMethod").value("NP_WAREHOUSE"))
            .andExpect(jsonPath("$.cityRef").value("city-1"))
            .andExpect(jsonPath("$.cityName").value("Київ"))
            .andExpect(jsonPath("$.warehouseRef").value("wh-12"))
            .andExpect(jsonPath("$.warehouseName").value("Відділення №12"))
            .andExpect(jsonPath("$.address").isEmpty())
            .andExpect(jsonPath("$.updatedAt").isString())
            .andExpect(jsonPath("$.length()").value(10));
    }

    @Test
    void aSecondSaveReplacesTheFirstAndTheCourierDropsTheWarehouse() throws Exception {
        MockHttpSession session = registerBuyer();
        save(session, WAREHOUSE).andExpect(status().isOk());

        save(session, """
            {"firstName":"Максим","lastName":"Коваль","phone":"+380501112233","deliveryMethod":"NP_COURIER",
             "cityRef":"city-2","cityName":"Львів","warehouseRef":"wh-12","warehouseName":"Відділення №12",
             "address":"вул. Городоцька, 1, кв. 5"}
            """).andExpect(status().isOk());

        mvc.perform(get("/api/me/delivery-profile").session(session))
            .andExpect(jsonPath("$.firstName").value("Максим"))
            .andExpect(jsonPath("$.deliveryMethod").value("NP_COURIER"))
            .andExpect(jsonPath("$.cityName").value("Львів"))
            .andExpect(jsonPath("$.warehouseRef").isEmpty())
            .andExpect(jsonPath("$.warehouseName").isEmpty())
            .andExpect(jsonPath("$.address").value("вул. Городоцька, 1, кв. 5"));
    }

    @Test
    void theCheckoutRulesWithEveryFailingFieldAndTheFirstAsTheCode() throws Exception {
        MockHttpSession session = registerBuyer();

        save(session, """
            {"firstName":"","lastName":"Шевченко","phone":"12345","deliveryMethod":"NP_POSTOMAT",
             "cityRef":"city-1","cityName":"Київ","warehouseRef":null,"warehouseName":null,"address":null}
            """)
            .andExpect(status().isBadRequest())
            .andExpect(jsonPath("$.error.code").value("CHECKOUT_NAME_INVALID"))
            .andExpect(jsonPath("$.error.fields.firstName").value("CHECKOUT_NAME_INVALID"))
            .andExpect(jsonPath("$.error.fields.phone").value("CHECKOUT_PHONE_INVALID"))
            .andExpect(jsonPath("$.error.fields.warehouseRef").value("DELIVERY_INVALID"))
            .andExpect(jsonPath("$.error.fields.lastName").doesNotExist());

        save(session, """
            {"firstName":"Софія","lastName":"Шевченко","phone":"0671234567","deliveryMethod":"NP_COURIER",
             "cityRef":"","cityName":"","warehouseRef":null,"warehouseName":null,"address":"ab"}
            """)
            .andExpect(status().isBadRequest())
            .andExpect(jsonPath("$.error.code").value("DELIVERY_INVALID"))
            .andExpect(jsonPath("$.error.fields.cityRef").value("DELIVERY_INVALID"))
            .andExpect(jsonPath("$.error.fields.address").value("DELIVERY_INVALID"));

        // Nothing was saved.
        mvc.perform(get("/api/me/delivery-profile").session(session)).andExpect(status().isNoContent());
    }

    @Test
    void eachBuyerSeesOnlyTheirOwn() throws Exception {
        MockHttpSession first = registerBuyer();
        MockHttpSession second = registerBuyer();
        save(first, WAREHOUSE).andExpect(status().isOk());

        mvc.perform(get("/api/me/delivery-profile").session(second)).andExpect(status().isNoContent());
    }

    @Test
    void onlyALoggedInBuyerWithCsrf() throws Exception {
        mvc.perform(get("/api/me/delivery-profile"))
            .andExpect(status().isUnauthorized())
            .andExpect(jsonPath("$.error.code").value("UNAUTHENTICATED"));

        MockHttpSession brand = registerBrand();
        mvc.perform(get("/api/me/delivery-profile").session(brand))
            .andExpect(status().isForbidden())
            .andExpect(jsonPath("$.error.code").value("FORBIDDEN"));

        MockHttpSession buyer = registerBuyer();
        mvc.perform(put("/api/me/delivery-profile").session(buyer)
                .contentType(MediaType.APPLICATION_JSON).content(WAREHOUSE))
            .andExpect(status().isForbidden());
    }

    private ResultActions save(MockHttpSession session, String body) throws Exception {
        return mvc.perform(put("/api/me/delivery-profile").session(session).with(csrf())
            .contentType(MediaType.APPLICATION_JSON).content(body));
    }

    private MockHttpSession registerBuyer() throws Exception {
        return (MockHttpSession) mvc.perform(post("/api/buyer/register").with(csrf())
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"name\":\"Софія\",\"login\":\"delivery-" + UUID.randomUUID()
                    + "@example.com\",\"password\":\"secret-123\"}"))
            .andExpect(status().isCreated())
            .andReturn().getRequest().getSession(false);
    }

    private MockHttpSession registerBrand() throws Exception {
        String domain = "d" + UUID.randomUUID().toString().substring(0, 12) + ".ua";
        return (MockHttpSession) mvc.perform(post("/api/brand/register").with(csrf())
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"email\":\"owner-" + UUID.randomUUID() + "@gmail.com\",\"password\":\"secret-123\","
                    + "\"contactName\":\"Olena\",\"name\":\"Lileya\",\"websiteUrl\":\"https://" + domain + "\"}"))
            .andExpect(status().isCreated())
            .andReturn().getRequest().getSession(false);
    }
}
