package ua.fulla.buyer;

import static io.zonky.test.db.AutoConfigureEmbeddedDatabase.DatabaseProvider.ZONKY;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.csrf;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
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

/** Buyer login, logout and GET /api/buyer/me (US-03, api.md §2.3, ADR-0018). */
@SpringBootTest(properties = "fulla.auth.max-attempts-per-minute=1000")
@AutoConfigureMockMvc
@AutoConfigureEmbeddedDatabase(provider = ZONKY)
class BuyerLoginTest {

    @Autowired
    MockMvc mvc;

    @Test
    void loginByEmailStartsABuyerSession() throws Exception {
        String email = "sofia-" + UUID.randomUUID().toString().substring(0, 8) + "@example.com";
        register("Софія", email);

        MockHttpSession session = session(login("  софія ", email.toUpperCase(), "secret-123")
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.email").value(email))
            .andExpect(jsonPath("$.phone").isEmpty())
            .andExpect(jsonPath("$.name").value("Софія")));

        mvc.perform(get("/api/buyer/me").session(session))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.id").isString())
            .andExpect(jsonPath("$.name").value("Софія"))
            .andExpect(jsonPath("$.email").value(email))
            .andExpect(jsonPath("$.phone").isEmpty())
            .andExpect(jsonPath("$.createdAt").isString())
            .andExpect(jsonPath("$.birthDate").isEmpty())
            // ADR-0012: the buyer's «Вподобане» limit (120 without FULLA+).
            .andExpect(jsonPath("$.favoritesLimit").value(120))
            .andExpect(jsonPath("$.length()").value(7));
        mvc.perform(get("/api/session").session(session)).andExpect(jsonPath("$.accountType").value("BUYER"));
    }

    @Test
    void loginByPhoneInAnyNotation() throws Exception {
        String digits = String.valueOf(100_000_000L + (long) (Math.random() * 899_999_999L)).substring(0, 9);
        register("Максим", "+380" + digits);

        login("Максим", "0" + digits, "secret-123")
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.phone").value("+380" + digits))
            .andExpect(jsonPath("$.email").isEmpty());
    }

    @Test
    void loginErrorsNameTheFieldInOrder() throws Exception {
        String email = "order-" + UUID.randomUUID().toString().substring(0, 8) + "@example.com";
        register("Олена", email);

        expectError(login("Олена", "nobody-" + email, "secret-123"), "EMAIL_NOT_FOUND", "login");
        expectError(login("Олена", "+380000000001", "secret-123"), "EMAIL_NOT_FOUND", "login");
        expectError(login("Олена", "not a login", "secret-123"), "EMAIL_NOT_FOUND", "login");
        // A wrong name AND a wrong password: the password comes first, the name is never revealed.
        expectError(login("Інша", email, "wrong-pass"), "WRONG_PASSWORD", "password");
        expectError(login("Інша", email, "secret-123"), "NAME_MISMATCH", "name");
        expectError(login(null, email, "secret-123"), "NAME_MISMATCH", "name");
    }

    @Test
    void logoutEndsTheSession() throws Exception {
        String email = "out-" + UUID.randomUUID().toString().substring(0, 8) + "@example.com";
        MockHttpSession session = register("Ірина", email);

        mvc.perform(post("/api/buyer/logout").with(csrf()).session(session)).andExpect(status().isNoContent());
        mvc.perform(get("/api/buyer/me").session(session))
            .andExpect(status().isUnauthorized())
            .andExpect(jsonPath("$.error.code").value("UNAUTHENTICATED"));
    }

    @Test
    void meWithoutASessionIs401AndABrandSessionIs403() throws Exception {
        mvc.perform(get("/api/buyer/me"))
            .andExpect(status().isUnauthorized())
            .andExpect(jsonPath("$.error.code").value("UNAUTHENTICATED"));
        mvc.perform(post("/api/buyer/logout").with(csrf())).andExpect(status().isUnauthorized());

        MockHttpSession brand = (MockHttpSession) mvc.perform(post("/api/brand/register").with(csrf())
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"email\":\"brand-" + UUID.randomUUID() + "@example.com\",\"password\":\"secret-123\","
                    + "\"contactName\":\"Olena\",\"name\":\"Test Brand\",\"websiteUrl\":\"https://brand.example.com\"}"))
            .andExpect(status().isCreated()).andReturn().getRequest().getSession(false);
        mvc.perform(get("/api/buyer/me").session(brand))
            .andExpect(status().isForbidden())
            .andExpect(jsonPath("$.error.code").value("FORBIDDEN"));
    }

    @Test
    void registrationStartsTheSessionThatMeReads() throws Exception {
        String email = "reg-" + UUID.randomUUID().toString().substring(0, 8) + "@example.com";
        mvc.perform(get("/api/buyer/me").session(register("Тарас", email)))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.name").value("Тарас"));
    }

    // ---------- helpers ----------

    private MockHttpSession register(String name, String login) throws Exception {
        return session(mvc.perform(post("/api/buyer/register").with(csrf())
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"name\":\"" + name + "\",\"login\":\"" + login + "\",\"password\":\"secret-123\"}"))
            .andExpect(status().isCreated()));
    }

    private ResultActions login(String name, String login, String password) throws Exception {
        String nameJson = name == null ? "null" : "\"" + name + "\"";
        return mvc.perform(post("/api/buyer/login").with(csrf())
            .contentType(MediaType.APPLICATION_JSON)
            .content("{\"name\":" + nameJson + ",\"login\":\"" + login + "\",\"password\":\"" + password + "\"}"));
    }

    private static MockHttpSession session(ResultActions result) {
        return (MockHttpSession) result.andReturn().getRequest().getSession(false);
    }

    private static void expectError(ResultActions result, String code, String field) throws Exception {
        result.andExpect(status().isUnauthorized())
            .andExpect(jsonPath("$.error.code").value(code))
            .andExpect(jsonPath("$.error.fields." + field).value(code));
    }
}
