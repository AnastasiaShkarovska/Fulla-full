package ua.fulla.admin;

import static io.zonky.test.db.AutoConfigureEmbeddedDatabase.DatabaseProvider.ZONKY;
import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.csrf;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import io.zonky.test.db.AutoConfigureEmbeddedDatabase;
import java.util.UUID;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.http.MediaType;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.mock.web.MockHttpSession;
import org.springframework.test.web.servlet.MockMvc;

/**
 * The FULLA administrator (ADR-0034): created only from the terminal command (here: its
 * service), logged in with a session of ROLE_ADMIN, the same 401 for a wrong email and a wrong
 * password, no registration endpoint, and no access to the brand's or the buyer's API.
 */
@SpringBootTest(properties = "fulla.auth.max-attempts-per-minute=1000")
@AutoConfigureMockMvc
@AutoConfigureEmbeddedDatabase(provider = ZONKY)
class AdminAuthTest {

    static final String PASSWORD = "a-long-admin-passphrase";

    @Autowired
    MockMvc mvc;

    @Autowired
    JdbcClient jdbc;

    @Autowired
    AdminAuthService service;

    String email;

    @BeforeEach
    void account() {
        email = "admin-" + UUID.randomUUID() + "@fulla.example";
        service.createOrReset("  " + email.toUpperCase() + " ", PASSWORD);
    }

    @Test
    void theAccountIsStoredWithABcryptHashAndANormalizedEmail() {
        String hash = jdbc.sql("SELECT password_hash FROM admin_accounts WHERE email = :email")
            .param("email", email).query(String.class).single();
        assertThat(hash).startsWith("$2").doesNotContain(PASSWORD);
    }

    @Test
    void theCommandRefusesAShortPasswordOrABadEmail() {
        assertThatThrownBy(() -> service.createOrReset("x@fulla.example", "short-pass"))
            .isInstanceOf(IllegalArgumentException.class).hasMessageNotContaining("short-pass");
        assertThatThrownBy(() -> service.createOrReset("not-an-email", PASSWORD))
            .isInstanceOf(IllegalArgumentException.class);
    }

    @Test
    void anAdministratorLogsInAndOut() throws Exception {
        MockHttpSession session = (MockHttpSession) mvc.perform(post("/api/admin/login").with(csrf())
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"email\":\"" + email + "\",\"password\":\"" + PASSWORD + "\"}"))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.email").value(email))
            .andReturn().getRequest().getSession();

        mvc.perform(get("/api/session").session(session))
            .andExpect(jsonPath("$.accountType").value("ADMIN"));
        mvc.perform(get("/api/admin/returns").session(session)).andExpect(status().isNotFound()); // checkout off
        // Not a brand, not a buyer.
        mvc.perform(get("/api/brand/profile").session(session)).andExpect(status().isForbidden());
        mvc.perform(get("/api/me/favorites").session(session)).andExpect(status().isForbidden());

        mvc.perform(post("/api/admin/logout").session(session).with(csrf())).andExpect(status().isNoContent());
        mvc.perform(get("/api/admin/returns").session(session)).andExpect(status().isUnauthorized());
    }

    @Test
    void aWrongEmailAndAWrongPasswordLookTheSame() throws Exception {
        for (String body : new String[] {
            "{\"email\":\"" + email + "\",\"password\":\"wrong-password-123\"}",
            "{\"email\":\"nobody@fulla.example\",\"password\":\"" + PASSWORD + "\"}",
            "{\"email\":\"\",\"password\":\"\"}",
            "{}"}) {
            mvc.perform(post("/api/admin/login").with(csrf()).contentType(MediaType.APPLICATION_JSON).content(body))
                .andExpect(status().isUnauthorized())
                .andExpect(jsonPath("$.error.code").value("INVALID_CREDENTIALS"))
                .andExpect(jsonPath("$.error.fields").doesNotExist());
        }
    }

    @Test
    void thereIsNoRegistration() throws Exception {
        mvc.perform(post("/api/admin/register").with(csrf()).contentType(MediaType.APPLICATION_JSON)
                .content("{\"email\":\"new@fulla.example\",\"password\":\"" + PASSWORD + "\"}"))
            .andExpect(status().isUnauthorized());
        assertThat(jdbc.sql("SELECT count(*) FROM admin_accounts WHERE email = 'new@fulla.example'")
            .query(Integer.class).single()).isZero();
    }

    @Test
    void aBrandOrBuyerPasswordIsNotAnAdminPassword() throws Exception {
        // The same email as a brand account: the admin table alone decides.
        jdbc.sql("INSERT INTO brand_accounts (email, password_hash) VALUES (:email, 'x')")
            .param("email", "brand-" + email).update();
        mvc.perform(post("/api/admin/login").with(csrf()).contentType(MediaType.APPLICATION_JSON)
                .content("{\"email\":\"brand-" + email + "\",\"password\":\"" + PASSWORD + "\"}"))
            .andExpect(status().isUnauthorized());
    }
}
