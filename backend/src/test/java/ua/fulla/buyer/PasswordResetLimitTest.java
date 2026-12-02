package ua.fulla.buyer;

import static io.zonky.test.db.AutoConfigureEmbeddedDatabase.DatabaseProvider.ZONKY;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.csrf;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import io.zonky.test.db.AutoConfigureEmbeddedDatabase;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.http.MediaType;
import org.springframework.test.web.servlet.MockMvc;

/**
 * The reset endpoints count toward the login attempt limit of the IP (ADR-0006): above
 * it → 429, for an unknown email too and for guessed codes.
 */
@SpringBootTest(properties = "fulla.auth.max-attempts-per-minute=3")
@AutoConfigureMockMvc
@AutoConfigureEmbeddedDatabase(provider = ZONKY)
class PasswordResetLimitTest {

    @Autowired
    MockMvc mvc;

    @Test
    void theFourthTryInAMinuteGets429() throws Exception {
        for (int i = 0; i < 2; i++) {
            request("nobody-" + i + "@example.com").andExpect(status().isOk());
        }
        mvc.perform(post("/api/buyer/password-reset/confirm").with(csrf()).contentType(MediaType.APPLICATION_JSON)
                .content("{\"email\":\"nobody@example.com\",\"code\":\"123456\",\"newPassword\":\"new-secret-1\"}"))
            .andExpect(status().isBadRequest())
            .andExpect(jsonPath("$.error.code").value("RESET_CODE_INVALID"));
        request("nobody-3@example.com")
            .andExpect(status().isTooManyRequests())
            .andExpect(jsonPath("$.error.code").value("TOO_MANY_REQUESTS"));
        mvc.perform(post("/api/buyer/password-reset/confirm").with(csrf()).contentType(MediaType.APPLICATION_JSON)
                .content("{\"email\":\"nobody@example.com\",\"code\":\"123456\",\"newPassword\":\"new-secret-1\"}"))
            .andExpect(status().isTooManyRequests());
    }

    private org.springframework.test.web.servlet.ResultActions request(String email) throws Exception {
        return mvc.perform(post("/api/buyer/password-reset/request").with(csrf()).contentType(MediaType.APPLICATION_JSON)
            .content("{\"email\":\"" + email + "\"}"));
    }
}
