package ua.fulla.advertising;

import static io.zonky.test.db.AutoConfigureEmbeddedDatabase.DatabaseProvider.ZONKY;
import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.csrf;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import io.zonky.test.db.AutoConfigureEmbeddedDatabase;
import java.util.UUID;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.CsvSource;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.http.MediaType;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.mock.web.MockHttpSession;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.ResultActions;

/** «Реклама на FULLA»: the public form, its validation and limit, the administrator's list. */
@SpringBootTest(properties = "fulla.advertising.max-requests-per-minute=3")
@AutoConfigureMockMvc
@AutoConfigureEmbeddedDatabase(provider = ZONKY)
class AdvertiseRequestsTest {

    private static final String VALID = """
        {"brandName":" Лілея ","contactName":"Олена","email":" Olena@Example.com ","phone":"067 123 45 67",
         "formats":["FEED_BOOST","HOME_BANNER","FEED_BOOST"],"message":"Весняна колекція\\nу березні",
         "privacyAccepted":true}""";
    private static int lastIp = 0;

    @Autowired
    MockMvc mvc;

    @Autowired
    JdbcClient jdbc;

    @Autowired
    PasswordEncoder encoder;

    /** Each test comes from its own address, so the tests don't share the limit. */
    private String ip;

    @BeforeEach
    void ownAddress() {
        ip = "10.9.0." + ++lastIp;
    }

    @Test
    void aGuestSendsARequestAndTheAdministratorSeesIt() throws Exception {
        send(VALID).andExpect(status().isNoContent());

        mvc.perform(get("/api/admin/advertise-requests").session(admin()))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$[0].id").isNotEmpty())
            .andExpect(jsonPath("$[0].brandName").value("Лілея"))
            .andExpect(jsonPath("$[0].contactName").value("Олена"))
            .andExpect(jsonPath("$[0].email").value("olena@example.com"))
            .andExpect(jsonPath("$[0].phone").value("+380671234567"))
            .andExpect(jsonPath("$[0].formats.length()").value(2))
            .andExpect(jsonPath("$[0].formats[0]").value("HOME_BANNER"))
            .andExpect(jsonPath("$[0].formats[1]").value("FEED_BOOST"))
            .andExpect(jsonPath("$[0].message").value("Весняна колекція\nу березні"))
            .andExpect(jsonPath("$[0].createdAt").isNotEmpty());
    }

    @Test
    void thePhoneIsOptional() throws Exception {
        send(VALID.replace("067 123 45 67", " ")).andExpect(status().isNoContent());
        send(VALID.replace("\"067 123 45 67\"", "null")).andExpect(status().isNoContent());
    }

    @ParameterizedTest
    @CsvSource(delimiter = '|', value = {
        "\" Лілея \" | \"Л\" | brandName",
        "\"Олена\" | \"  \" | contactName",
        "Olena@Example.com | olena@example | email",
        "067 123 45 67 | 12345 | phone",
        "[\"FEED_BOOST\",\"HOME_BANNER\",\"FEED_BOOST\"] | [] | formats",
        "\"Весняна колекція\\nу березні\" | \" \\n \" | message",
        "\"Весняна колекція\\nу березні\" | \"a\\u0000b\" | message",
        "\"Весняна колекція\\nу березні\" | null | message",
        "true | false | privacyAccepted",
    })
    void aWrongFieldIsRefusedAndNothingIsSaved(String from, String to, String field) throws Exception {
        long before = count();
        assertThat(VALID).contains(from);
        send(VALID.replace(from, to))
            .andExpect(status().isBadRequest())
            .andExpect(jsonPath("$.error.code").value("VALIDATION_FAILED"))
            .andExpect(jsonPath("$.error.fields." + field).value("VALIDATION_FAILED"));
        assertThat(count()).isEqualTo(before);
    }

    @Test
    void tooLongAMessageAndAnUnknownFormatAreRefused() throws Exception {
        send(VALID.replace("Весняна", "я".repeat(1001))).andExpect(status().isBadRequest());
        send(VALID.replace("HOME_BANNER", "POPUP")).andExpect(status().isBadRequest())
            .andExpect(jsonPath("$.error.code").value("VALIDATION_FAILED"));
    }

    @Test
    void theFourthRequestOfAMinuteIsRefused() throws Exception {
        for (int i = 0; i < 3; i++) {
            send(VALID).andExpect(status().isNoContent());
        }
        long before = count();
        send(VALID).andExpect(status().isTooManyRequests())
            .andExpect(jsonPath("$.error.code").value("TOO_MANY_REQUESTS"));
        assertThat(count()).isEqualTo(before);
    }

    @Test
    void needsACsrfTokenAndOnlyTheAdministratorReads() throws Exception {
        mvc.perform(post("/api/advertise-requests").contentType(MediaType.APPLICATION_JSON).content(VALID))
            .andExpect(status().isForbidden());
        mvc.perform(get("/api/admin/advertise-requests")).andExpect(status().isUnauthorized());
        var buyer = (MockHttpSession) mvc.perform(post("/api/buyer/register").with(csrf())
                .with(request -> {
                    request.setRemoteAddr(ip);
                    return request;
                })
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"name\":\"Ira\",\"login\":\"ad-" + UUID.randomUUID()
                    + "@example.com\",\"password\":\"secret-123\"}"))
            .andExpect(status().isCreated())
            .andReturn().getRequest().getSession(false);
        mvc.perform(get("/api/admin/advertise-requests").session(buyer)).andExpect(status().isForbidden());
    }

    private ResultActions send(String body) throws Exception {
        return mvc.perform(post("/api/advertise-requests").with(csrf())
            .with(request -> {
                request.setRemoteAddr(ip);
                return request;
            })
            .contentType(MediaType.APPLICATION_JSON).content(body));
    }

    private long count() {
        return jdbc.sql("SELECT count(*) FROM advertise_requests").query(Long.class).single();
    }

    private MockHttpSession admin() throws Exception {
        String email = "admin-" + UUID.randomUUID() + "@fulla.example";
        jdbc.sql("INSERT INTO admin_accounts (email, password_hash) VALUES (:e, :h)")
            .param("e", email).param("h", encoder.encode("a-long-admin-passphrase")).update();
        return (MockHttpSession) mvc.perform(post("/api/admin/login").with(csrf())
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"email\":\"" + email + "\",\"password\":\"a-long-admin-passphrase\"}"))
            .andExpect(status().isOk())
            .andReturn().getRequest().getSession();
    }
}
