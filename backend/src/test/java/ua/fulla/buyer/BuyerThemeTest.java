package ua.fulla.buyer;

import static io.zonky.test.db.AutoConfigureEmbeddedDatabase.DatabaseProvider.ZONKY;
import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.csrf;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.patch;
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
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.mock.web.MockHttpSession;
import org.springframework.test.web.servlet.MockMvc;

/** «Тема сайту»: GET / PATCH /api/me/settings, stored in buyer_accounts.theme. */
@SpringBootTest
@AutoConfigureMockMvc
@AutoConfigureEmbeddedDatabase(provider = ZONKY)
class BuyerThemeTest {

    @Autowired
    MockMvc mvc;

    @Autowired
    JdbcClient jdbc;

    @Test
    void onlyABuyerAndThePatchNeedsCsrf() throws Exception {
        mvc.perform(get("/api/me/settings")).andExpect(status().isUnauthorized());
        mvc.perform(patch("/api/me/settings").session(buyer("csrf")).contentType(MediaType.APPLICATION_JSON)
                .content("{\"theme\":\"dark\"}"))
            .andExpect(status().isForbidden());
    }

    @Test
    void autoUntilChosenThenTheSavedThemeInEverySession() throws Exception {
        String email = "theme-" + UUID.randomUUID() + "@example.com";
        MockHttpSession first = register(email);
        mvc.perform(get("/api/me/settings").session(first))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.theme").value("auto"));

        for (String theme : new String[] {"eye", "auto", "dark"}) {
            mvc.perform(patch("/api/me/settings").session(first).with(csrf())
                    .contentType(MediaType.APPLICATION_JSON).content("{\"theme\":\"" + theme + "\"}"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.theme").value(theme));
        }
        assertThat(jdbc.sql("SELECT theme FROM buyer_accounts WHERE email = :email").param("email", email)
            .query(String.class).single()).isEqualTo("dark");

        // A new login (another device) gets the stored value.
        MockHttpSession second = (MockHttpSession) mvc.perform(post("/api/buyer/login").with(csrf())
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"name\":\"Софія\",\"login\":\"" + email + "\",\"password\":\"secret-123\"}"))
            .andExpect(status().isOk())
            .andReturn().getRequest().getSession(false);
        mvc.perform(get("/api/me/settings").session(second)).andExpect(jsonPath("$.theme").value("dark"));

        // An empty PATCH changes nothing.
        mvc.perform(patch("/api/me/settings").session(second).with(csrf())
                .contentType(MediaType.APPLICATION_JSON).content("{}"))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.theme").value("dark"));
    }

    @Test
    void anUnknownThemeIsRefusedAndNothingChanges() throws Exception {
        MockHttpSession buyer = buyer("bad");
        mvc.perform(patch("/api/me/settings").session(buyer).with(csrf())
                .contentType(MediaType.APPLICATION_JSON).content("{\"theme\":\"pink\"}"))
            .andExpect(status().isBadRequest())
            .andExpect(jsonPath("$.error.code").value("VALIDATION_FAILED"))
            .andExpect(jsonPath("$.error.fields.theme").value("VALIDATION_FAILED"));
        mvc.perform(get("/api/me/settings").session(buyer)).andExpect(jsonPath("$.theme").value("auto"));
    }

    @Test
    void lightIsNoLongerAChoice() throws Exception {
        MockHttpSession buyer = buyer("light");
        mvc.perform(patch("/api/me/settings").session(buyer).with(csrf())
                .contentType(MediaType.APPLICATION_JSON).content("{\"theme\":\"light\"}"))
            .andExpect(status().isBadRequest())
            .andExpect(jsonPath("$.error.fields.theme").value("VALIDATION_FAILED"));
        mvc.perform(get("/api/me/settings").session(buyer)).andExpect(jsonPath("$.theme").value("auto"));
    }

    /** V20270109_1200: a stored 'light' became 'auto', and the CHECK refuses 'light' now. */
    @Test
    void theDatabaseRefusesLight() throws Exception {
        String email = "theme-light-db-" + UUID.randomUUID() + "@example.com";
        register(email);
        assertThatThrownBy(() -> jdbc.sql("UPDATE buyer_accounts SET theme = 'light' WHERE email = :email")
                .param("email", email).update())
            .hasMessageContaining("buyer_accounts_theme");
    }

    @Test
    void theDatabaseRefusesAnUnknownThemeToo() throws Exception {
        String email = "theme-db-" + UUID.randomUUID() + "@example.com";
        register(email);
        assertThatThrownBy(() -> jdbc.sql("UPDATE buyer_accounts SET theme = 'neon' WHERE email = :email")
                .param("email", email).update())
            .hasMessageContaining("buyer_accounts_theme");
    }

    private MockHttpSession buyer(String tag) throws Exception {
        return register("theme-" + tag + "-" + UUID.randomUUID() + "@example.com");
    }

    private MockHttpSession register(String email) throws Exception {
        return (MockHttpSession) mvc.perform(post("/api/buyer/register").with(csrf())
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"name\":\"Софія\",\"login\":\"" + email + "\",\"password\":\"secret-123\"}"))
            .andExpect(status().isCreated())
            .andReturn().getRequest().getSession(false);
    }
}
