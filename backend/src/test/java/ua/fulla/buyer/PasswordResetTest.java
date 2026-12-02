package ua.fulla.buyer;

import static io.zonky.test.db.AutoConfigureEmbeddedDatabase.DatabaseProvider.ZONKY;
import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.csrf;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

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

/** Buyer password reset by email (api.md §2.3, ADR-0026). The "mail" is recorded, not logged. */
@SpringBootTest(properties = "fulla.auth.max-attempts-per-minute=1000")
@AutoConfigureMockMvc
@AutoConfigureEmbeddedDatabase(provider = ZONKY)
class PasswordResetTest {

    static final String PASSWORD = "secret-123";
    static final String NEW_PASSWORD = "new-secret-1";

    /** What the mailer was asked to send. */
    record Sent(String email, String link) {}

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
        public void sendResetLink(String email, String link) {
            sent.add(new Sent(email, link));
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
    void aKnownAndAnUnknownEmailGetTheSameAnswerOnlyTheKnownOneGetsALink() throws Exception {
        String email = email();
        register("Софія", email);

        String known = requestReset("  " + email.toUpperCase() + " ")
            .andExpect(status().isNoContent()).andReturn().getResponse().getContentAsString();
        String unknown = requestReset(email())
            .andExpect(status().isNoContent()).andReturn().getResponse().getContentAsString();

        assertThat(known).isEqualTo(unknown).isEmpty();
        assertThat(mailer.sent).hasSize(1);
        assertThat(mailer.sent.getFirst().email()).isEqualTo(email);
        assertThat(mailer.sent.getFirst().link()).matches("http://localhost:5173/reset-password\\?token=[A-Za-z0-9_-]{43}");
    }

    @Test
    void onlyTheHashOfTheTokenIsStoredWithA30MinuteLife() throws Exception {
        String email = email();
        register("Ірина", email);
        String token = linkToken(email);

        var row = jdbc.sql("""
                SELECT t.token_hash, extract(epoch FROM t.expires_at - t.created_at) AS ttl
                FROM buyer_password_reset_tokens t JOIN buyer_accounts b ON b.id = t.buyer_id
                WHERE b.email = :email
                """).param("email", email).query().singleRow();
        assertThat(row.get("token_hash")).isEqualTo(PasswordResetService.hash(token)).isNotEqualTo(token);
        assertThat(((Number) row.get("ttl")).doubleValue()).isBetween(1799.0, 1801.0);
    }

    @Test
    void afterTheResetTheOldPasswordFailsTheNewOneWorksAndOldSessionsEnd() throws Exception {
        String email = email();
        MockHttpSession oldSession = register("Ольга", email);
        String token = linkToken(email);

        confirm(token, NEW_PASSWORD).andExpect(status().isNoContent());

        assertThat(oldSession.isInvalid()).isTrue();
        mvc.perform(get("/api/buyer/me").session(oldSession)).andExpect(status().isUnauthorized());
        login("Ольга", email, PASSWORD).andExpect(status().isUnauthorized())
            .andExpect(jsonPath("$.error.code").value("WRONG_PASSWORD"));
        login("Ольга", email, NEW_PASSWORD).andExpect(status().isOk());
    }

    @Test
    void aUsedLinkIsRefused() throws Exception {
        String email = email();
        register("Тарас", email);
        String token = linkToken(email);

        confirm(token, NEW_PASSWORD).andExpect(status().isNoContent());
        confirm(token, "another-secret-2")
            .andExpect(status().isBadRequest())
            .andExpect(jsonPath("$.error.code").value("RESET_TOKEN_INVALID"));
        login("Тарас", email, NEW_PASSWORD).andExpect(status().isOk());
    }

    @Test
    void anExpiredLinkIsRefused() throws Exception {
        String email = email();
        register("Марта", email);
        String token = linkToken(email);
        // 31 minutes later: move the link's times back instead of waiting.
        jdbc.sql("""
                UPDATE buyer_password_reset_tokens
                SET created_at = created_at - interval '31 minutes', expires_at = expires_at - interval '31 minutes'
                WHERE token_hash = :hash
                """).param("hash", PasswordResetService.hash(token)).update();

        confirm(token, NEW_PASSWORD)
            .andExpect(status().isBadRequest())
            .andExpect(jsonPath("$.error.code").value("RESET_TOKEN_INVALID"));
        login("Марта", email, PASSWORD).andExpect(status().isOk());
    }

    @Test
    void aNewerLinkEndsTheOlderOneAndAnUnknownTokenIsRefused() throws Exception {
        String email = email();
        register("Віра", email);
        String first = linkToken(email);
        String second = linkToken(email);

        confirm(first, NEW_PASSWORD).andExpect(status().isBadRequest())
            .andExpect(jsonPath("$.error.code").value("RESET_TOKEN_INVALID"));
        confirm("not-a-real-token", NEW_PASSWORD).andExpect(status().isBadRequest())
            .andExpect(jsonPath("$.error.code").value("RESET_TOKEN_INVALID"));
        confirm(second, NEW_PASSWORD).andExpect(status().isNoContent());
    }

    @Test
    void theNewPasswordHasTheRegistrationRulesAndTheEmailItsFormat() throws Exception {
        String email = email();
        register("Дарина", email);
        String token = linkToken(email);

        confirm(token, "short")
            .andExpect(status().isBadRequest())
            .andExpect(jsonPath("$.error.code").value("PASSWORD_TOO_SHORT"))
            .andExpect(jsonPath("$.error.fields.newPassword").value("PASSWORD_TOO_SHORT"));
        // The refused try did not use the link.
        confirm(token, NEW_PASSWORD).andExpect(status().isNoContent());

        requestReset("no-at-sign")
            .andExpect(status().isBadRequest())
            .andExpect(jsonPath("$.error.fields.email").value("EMAIL_TAKEN_OR_INVALID"));
    }

    @Test
    void withoutCsrf403() throws Exception {
        mvc.perform(post("/api/buyer/password-reset").contentType(MediaType.APPLICATION_JSON)
                .content("{\"email\":\"" + email() + "\"}"))
            .andExpect(status().isForbidden())
            .andExpect(jsonPath("$.error.code").value("FORBIDDEN"));
        assertThat(mailer.sent).isEmpty();
    }

    // ---------- helpers ----------

    /** Asks for a link and returns its token (from the recorded mail). */
    private String linkToken(String email) throws Exception {
        requestReset(email).andExpect(status().isNoContent());
        String link = mailer.sent.getLast().link();
        return link.substring(link.indexOf("token=") + "token=".length());
    }

    private ResultActions requestReset(String email) throws Exception {
        return mvc.perform(post("/api/buyer/password-reset").with(csrf())
            .contentType(MediaType.APPLICATION_JSON)
            .content("{\"email\":\"" + email + "\"}"));
    }

    private ResultActions confirm(String token, String newPassword) throws Exception {
        return mvc.perform(post("/api/buyer/password-reset/confirm").with(csrf())
            .contentType(MediaType.APPLICATION_JSON)
            .content("{\"token\":\"" + token + "\",\"newPassword\":\"" + newPassword + "\"}"));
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
