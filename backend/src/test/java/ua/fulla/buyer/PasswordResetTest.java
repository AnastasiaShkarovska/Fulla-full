package ua.fulla.buyer;

import static io.zonky.test.db.AutoConfigureEmbeddedDatabase.DatabaseProvider.ZONKY;
import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.csrf;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.jayway.jsonpath.JsonPath;
import io.zonky.test.db.AutoConfigureEmbeddedDatabase;
import java.util.List;
import java.util.UUID;
import java.util.concurrent.CopyOnWriteArrayList;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.context.TestConfiguration;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Primary;
import org.springframework.http.MediaType;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.mock.web.MockHttpSession;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.ResultActions;

/**
 * Buyer password reset by a 6-digit code (api.md §2.3), in DEMO mode: the code comes back in the
 * answer. The "mail" is recorded, not logged.
 */
@SpringBootTest(properties = {
    "fulla.auth.max-attempts-per-minute=1000",
    "fulla.password-reset.demo-code-in-response=true"})
@AutoConfigureMockMvc
@AutoConfigureEmbeddedDatabase(provider = ZONKY)
class PasswordResetTest {

    static final String PASSWORD = "secret-123";
    static final String NEW_PASSWORD = "new-secret-1";

    /** What the mailer was asked to send. */
    record Sent(String email, String code) {}

    @TestConfiguration
    static class RecordingMailerConfig {
        @Bean
        @Primary
        RecordingMailer recordingMailer() {
            return new RecordingMailer();
        }
    }

    static class RecordingMailer implements PasswordResetMailer {
        final List<Sent> sent = new CopyOnWriteArrayList<>();

        @Override
        public void sendResetCode(String email, String code) {
            sent.add(new Sent(email, code));
        }
    }

    @Autowired
    MockMvc mvc;

    @Autowired
    RecordingMailer mailer;

    @Autowired
    JdbcClient jdbc;

    @BeforeEach
    void clearMail() {
        mailer.sent.clear();
    }

    @Test
    void theRightCodeChangesThePasswordTheOldOneNoLongerWorksAndOldSessionsEnd() throws Exception {
        String email = email();
        MockHttpSession oldSession = register("Ольга", email);
        String code = code(email);

        assertThat(code).matches("\\d{6}");
        assertThat(mailer.sent).containsExactly(new Sent(email, code));
        // only a BCrypt hash is stored, valid for 15 minutes
        var row = jdbc.sql("""
                SELECT c.code_hash, extract(epoch FROM c.expires_at - c.created_at) AS ttl
                FROM buyer_password_reset_codes c JOIN buyer_accounts b ON b.id = c.buyer_id
                WHERE b.email = :email
                """).param("email", email).query().singleRow();
        assertThat((String) row.get("code_hash")).startsWith("$2").doesNotContain(code);
        assertThat(((Number) row.get("ttl")).doubleValue()).isBetween(899.0, 901.0);

        confirm(email, code, NEW_PASSWORD).andExpect(status().isNoContent());

        assertThat(oldSession.isInvalid()).isTrue();
        mvc.perform(get("/api/buyer/me").session(oldSession)).andExpect(status().isUnauthorized());
        login("Ольга", email, PASSWORD).andExpect(status().isUnauthorized())
            .andExpect(jsonPath("$.error.code").value("WRONG_PASSWORD"));
        login("Ольга", email, NEW_PASSWORD).andExpect(status().isOk());
    }

    @Test
    void anUnknownEmailGetsTheSameAnswerWithoutACode() throws Exception {
        String email = email();
        register("Софія", email);

        requestReset("  " + email.toUpperCase() + " ").andExpect(status().isOk())
            .andExpect(jsonPath("$.demoCode").isString());
        String unknown = requestReset(email()).andExpect(status().isOk())
            .andReturn().getResponse().getContentAsString();

        assertThat(unknown).isEqualTo("{\"demoCode\":null}");
        assertThat(mailer.sent).hasSize(1);
        confirm(email(), "123456", NEW_PASSWORD).andExpect(status().isBadRequest())
            .andExpect(jsonPath("$.error.code").value("RESET_CODE_INVALID"));
    }

    @Test
    void aWrongCodeIsRefusedAndAfterFiveWrongTriesTheRightOneToo() throws Exception {
        String email = email();
        register("Тарас", email);
        String code = code(email);
        String wrong = code.equals("000000") ? "111111" : "000000";

        for (int i = 0; i < 5; i++) {
            confirm(email, wrong, NEW_PASSWORD).andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.error.code").value("RESET_CODE_INVALID"));
        }
        confirm(email, code, NEW_PASSWORD).andExpect(status().isBadRequest())
            .andExpect(jsonPath("$.error.code").value("RESET_CODE_INVALID"));
        login("Тарас", email, PASSWORD).andExpect(status().isOk());
    }

    @Test
    void aUsedCodeIsRefused() throws Exception {
        String email = email();
        register("Віра", email);
        String code = code(email);

        confirm(email, code, NEW_PASSWORD).andExpect(status().isNoContent());
        confirm(email, code, "another-secret-2").andExpect(status().isBadRequest())
            .andExpect(jsonPath("$.error.code").value("RESET_CODE_INVALID"));
        login("Віра", email, NEW_PASSWORD).andExpect(status().isOk());
    }

    @Test
    void anExpiredCodeIsRefused() throws Exception {
        String email = email();
        register("Марта", email);
        String code = code(email);
        // 16 minutes later: move the code's times back instead of waiting.
        jdbc.sql("""
                UPDATE buyer_password_reset_codes
                SET created_at = created_at - interval '16 minutes', expires_at = expires_at - interval '16 minutes'
                WHERE buyer_id = (SELECT id FROM buyer_accounts WHERE email = :email)
                """).param("email", email).update();

        confirm(email, code, NEW_PASSWORD).andExpect(status().isBadRequest())
            .andExpect(jsonPath("$.error.code").value("RESET_CODE_INVALID"));
        login("Марта", email, PASSWORD).andExpect(status().isOk());
    }

    @Test
    void aNewRequestEndsTheOlderCode() throws Exception {
        String email = email();
        register("Дарина", email);
        String first = code(email);
        String second = code(email);

        if (!first.equals(second)) {
            confirm(email, first, NEW_PASSWORD).andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.error.code").value("RESET_CODE_INVALID"));
        }
        confirm(email, second, NEW_PASSWORD).andExpect(status().isNoContent());
    }

    @Test
    void withoutCsrf403() throws Exception {
        mvc.perform(post("/api/buyer/password-reset/request").contentType(MediaType.APPLICATION_JSON)
                .content("{\"email\":\"" + email() + "\"}"))
            .andExpect(status().isForbidden())
            .andExpect(jsonPath("$.error.code").value("FORBIDDEN"));
        assertThat(mailer.sent).isEmpty();
    }

    // ---------- helpers ----------

    /** Asks for a code and returns it (from the DEMO answer). */
    private String code(String email) throws Exception {
        String body = requestReset(email).andExpect(status().isOk()).andReturn().getResponse().getContentAsString();
        return JsonPath.read(body, "$.demoCode");
    }

    private ResultActions requestReset(String email) throws Exception {
        return mvc.perform(post("/api/buyer/password-reset/request").with(csrf())
            .contentType(MediaType.APPLICATION_JSON)
            .content("{\"email\":\"" + email + "\"}"));
    }

    private ResultActions confirm(String email, String code, String newPassword) throws Exception {
        return mvc.perform(post("/api/buyer/password-reset/confirm").with(csrf())
            .contentType(MediaType.APPLICATION_JSON)
            .content("{\"email\":\"" + email + "\",\"code\":\"" + code + "\",\"newPassword\":\"" + newPassword + "\"}"));
    }

    private MockHttpSession register(String name, String login) throws Exception {
        return (MockHttpSession) mvc.perform(post("/api/buyer/register").with(csrf())
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"name\":\"" + name + "\",\"login\":\"" + login + "\",\"password\":\"" + PASSWORD + "\"}"))
            .andExpect(status().isCreated())
            .andReturn().getRequest().getSession(false);
    }

    private ResultActions login(String name, String login, String password) throws Exception {
        return mvc.perform(post("/api/buyer/login").with(csrf())
            .contentType(MediaType.APPLICATION_JSON)
            .content("{\"name\":\"" + name + "\",\"login\":\"" + login + "\",\"password\":\"" + password + "\"}"));
    }

    private static String email() {
        return "r-" + UUID.randomUUID().toString().substring(0, 8) + "@example.com";
    }
}
