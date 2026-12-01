package ua.fulla.buyer;

import static io.zonky.test.db.AutoConfigureEmbeddedDatabase.DatabaseProvider.ZONKY;
import static org.assertj.core.api.Assertions.assertThat;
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
import org.springframework.mock.web.MockHttpSession;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.ResultActions;
import ua.fulla.common.BirthYear;

/** PATCH /api/me/profile and POST /api/me/password (api.md §2.3): the buyer edits own data. */
@SpringBootTest(properties = "fulla.auth.max-attempts-per-minute=1000")
@AutoConfigureMockMvc
@AutoConfigureEmbeddedDatabase(provider = ZONKY)
class BuyerProfileTest {

    static final String PASSWORD = "secret-123";

    @Autowired
    MockMvc mvc;

    @Autowired
    javax.sql.DataSource dataSource;

    // ---------- PATCH /api/me/profile ----------

    @Test
    void theNameChangesWithoutThePassword() throws Exception {
        String email = email();
        MockHttpSession session = register("Софія", email);

        profile(session, "  Софія Петренко ", email, null, null)
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.name").value("Софія Петренко"))
            .andExpect(jsonPath("$.email").value(email))
            .andExpect(jsonPath("$.phone").isEmpty())
            .andExpect(jsonPath("$.id").isString())
            .andExpect(jsonPath("$.createdAt").isString())
            .andExpect(jsonPath("$.birthYear").isEmpty())
            .andExpect(jsonPath("$.length()").value(6));
        mvc.perform(get("/api/buyer/me").session(session)).andExpect(jsonPath("$.name").value("Софія Петренко"));
    }

    @Test
    void theEmailChangesWithTheRightPasswordAndTheSessionCarriesIt() throws Exception {
        MockHttpSession session = register("Максим", email());
        String newEmail = email();

        profile(session, "Максим", newEmail.toUpperCase(), null, PASSWORD)
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.email").value(newEmail));
        mvc.perform(get("/api/session").session(session)).andExpect(jsonPath("$.email").value(newEmail));
        // The new email logs in.
        login("Максим", newEmail, PASSWORD).andExpect(status().isOk());
    }

    @Test
    void aPhoneIsAddedInAnyNotationAndTheEmailCanBeRemoved() throws Exception {
        String email = email();
        MockHttpSession session = register("Ірина", email);
        String digits = digits();

        profile(session, "Ірина", email, "0" + digits, PASSWORD)
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.email").value(email))
            .andExpect(jsonPath("$.phone").value("+380" + digits));
        profile(session, "Ірина", "", "+380" + digits, PASSWORD)
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.email").isEmpty())
            .andExpect(jsonPath("$.phone").value("+380" + digits));
        mvc.perform(get("/api/session").session(session)).andExpect(jsonPath("$.email").value("+380" + digits));
    }

    @Test
    void neitherEmailNorPhoneIsRefused() throws Exception {
        String email = email();
        MockHttpSession session = register("Олена", email);

        profile(session, "Олена", " ", null, PASSWORD)
            .andExpect(status().isBadRequest())
            .andExpect(jsonPath("$.error.code").value("VALIDATION_FAILED"))
            .andExpect(jsonPath("$.error.fields.email").value("VALIDATION_FAILED"))
            .andExpect(jsonPath("$.error.fields.phone").value("VALIDATION_FAILED"));
    }

    @Test
    void wrongFormatsAndAnEmptyNameAreRefusedOnTheirFields() throws Exception {
        String email = email();
        MockHttpSession session = register("Тарас", email);

        profile(session, " ", email, null, null)
            .andExpect(status().isBadRequest())
            .andExpect(jsonPath("$.error.code").value("VALIDATION_FAILED"))
            .andExpect(jsonPath("$.error.fields.name").value("VALIDATION_FAILED"));
        profile(session, "Тарас", "no-at-sign", null, PASSWORD)
            .andExpect(status().isBadRequest())
            .andExpect(jsonPath("$.error.fields.email").value("EMAIL_TAKEN_OR_INVALID"));
        profile(session, "Тарас", email, "12", PASSWORD)
            .andExpect(status().isBadRequest())
            .andExpect(jsonPath("$.error.fields.phone").value("LOGIN_INVALID"));
    }

    @Test
    void aTakenEmailOrPhoneIsNamed() throws Exception {
        String takenEmail = email();
        register("Перший", takenEmail);
        String digits = digits();
        register("Другий", "+380" + digits);
        MockHttpSession session = register("Третій", email());

        profile(session, "Третій", takenEmail, null, PASSWORD)
            .andExpect(status().isConflict())
            .andExpect(jsonPath("$.error.code").value("EMAIL_TAKEN_OR_INVALID"))
            .andExpect(jsonPath("$.error.fields.email").value("EMAIL_TAKEN_OR_INVALID"));
        profile(session, "Третій", null, "+380" + digits, PASSWORD)
            .andExpect(status().isConflict())
            .andExpect(jsonPath("$.error.fields.phone").value("EMAIL_TAKEN_OR_INVALID"));
    }

    @Test
    void changingTheEmailNeedsTheRightCurrentPassword() throws Exception {
        String email = email();
        MockHttpSession session = register("Анна", email);

        profile(session, "Анна", email(), null, null)
            .andExpect(status().isBadRequest())
            .andExpect(jsonPath("$.error.code").value("VALIDATION_FAILED"))
            .andExpect(jsonPath("$.error.fields.currentPassword").value("VALIDATION_FAILED"));
        profile(session, "Анна", email(), null, "wrong-pass")
            .andExpect(status().isUnauthorized())
            .andExpect(jsonPath("$.error.code").value("WRONG_PASSWORD"))
            .andExpect(jsonPath("$.error.fields.currentPassword").value("WRONG_PASSWORD"));
        // Nothing changed, and the session is still there.
        mvc.perform(get("/api/buyer/me").session(session))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.email").value(email));
    }

    // ---------- POST /api/me/password ----------

    @Test
    void aWrongCurrentPasswordIsRefused() throws Exception {
        MockHttpSession session = register("Богдан", email());

        password(session, "wrong-pass", "new-secret-1")
            .andExpect(status().isUnauthorized())
            .andExpect(jsonPath("$.error.code").value("WRONG_PASSWORD"))
            .andExpect(jsonPath("$.error.fields.currentPassword").value("WRONG_PASSWORD"));
        mvc.perform(get("/api/buyer/me").session(session)).andExpect(status().isOk());
    }

    @Test
    void aWeakNewPasswordIsRefused() throws Exception {
        MockHttpSession session = register("Дарина", email());

        password(session, PASSWORD, "short")
            .andExpect(status().isBadRequest())
            .andExpect(jsonPath("$.error.code").value("PASSWORD_TOO_SHORT"))
            .andExpect(jsonPath("$.error.fields.newPassword").value("PASSWORD_TOO_SHORT"));
        password(session, "", "new-secret-1")
            .andExpect(status().isBadRequest())
            .andExpect(jsonPath("$.error.fields.currentPassword").value("VALIDATION_FAILED"));
    }

    @Test
    void theNewPasswordWorksAndEndsTheOtherSessionsOnly() throws Exception {
        String email = email();
        MockHttpSession first = register("Ольга", email);
        MockHttpSession second = session(login("Ольга", email, PASSWORD).andExpect(status().isOk()));
        MockHttpSession other = register("Хтось", email());

        password(first, PASSWORD, "new-secret-1").andExpect(status().isNoContent());

        assertThat(second.isInvalid()).isTrue();
        assertThat(first.isInvalid()).isFalse();
        assertThat(other.isInvalid()).isFalse();
        mvc.perform(get("/api/buyer/me").session(first)).andExpect(status().isOk());
        login("Ольга", email, PASSWORD).andExpect(status().isUnauthorized());
        login("Ольга", email, "new-secret-1").andExpect(status().isOk());
    }

    // ---------- access ----------

    @Test
    void withoutASession401() throws Exception {
        mvc.perform(patch("/api/me/profile").with(csrf()).contentType(MediaType.APPLICATION_JSON)
                .content("{\"name\":\"X\",\"email\":\"x@example.com\"}"))
            .andExpect(status().isUnauthorized())
            .andExpect(jsonPath("$.error.code").value("UNAUTHENTICATED"));
        mvc.perform(post("/api/me/password").with(csrf()).contentType(MediaType.APPLICATION_JSON)
                .content("{\"currentPassword\":\"a\",\"newPassword\":\"new-secret-1\"}"))
            .andExpect(status().isUnauthorized());
    }

    @Test
    void withoutCsrf403() throws Exception {
        MockHttpSession session = register("Віра", email());

        mvc.perform(patch("/api/me/profile").session(session).contentType(MediaType.APPLICATION_JSON)
                .content("{\"name\":\"Віра Нова\",\"email\":\"x@example.com\"}"))
            .andExpect(status().isForbidden())
            .andExpect(jsonPath("$.error.code").value("FORBIDDEN"));
        mvc.perform(post("/api/me/password").session(session).contentType(MediaType.APPLICATION_JSON)
                .content("{\"currentPassword\":\"" + PASSWORD + "\",\"newPassword\":\"new-secret-1\"}"))
            .andExpect(status().isForbidden());
        mvc.perform(get("/api/buyer/me").session(session)).andExpect(jsonPath("$.name").value("Віра"));
    }

    @Test
    void aBrandSessionGets403() throws Exception {
        MockHttpSession brand = session(mvc.perform(post("/api/brand/register").with(csrf())
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"contactName\":\"Ірина\",\"name\":\"Brand " + UUID.randomUUID().toString().substring(0, 6)
                    + "\",\"websiteUrl\":\"https://brand.ua\",\"email\":\"" + email()
                    + "\",\"password\":\"" + PASSWORD + "\"}"))
            .andExpect(status().isCreated()));

        mvc.perform(patch("/api/me/profile").session(brand).with(csrf()).contentType(MediaType.APPLICATION_JSON)
                .content("{\"name\":\"X\",\"email\":\"x@example.com\"}"))
            .andExpect(status().isForbidden());
    }

    // ---------- birth year (ADR-0024) ----------

    @Test
    void theBirthYearIsSavedWithoutThePasswordAndCanBeCleared() throws Exception {
        String email = email();
        MockHttpSession session = register("Олена", email);

        profileWithBirthYear(session, email, "2002")
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.birthYear").value(2002));
        mvc.perform(get("/api/buyer/me").session(session)).andExpect(jsonPath("$.birthYear").value(2002));

        profileWithBirthYear(session, email, "null")
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.birthYear").isEmpty());

        profileWithBirthYear(session, email, "2002").andExpect(status().isOk());
        // An empty value from the form also clears it.
        profileWithBirthYear(session, email, "\"\"")
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.birthYear").isEmpty());
        mvc.perform(get("/api/buyer/me").session(session)).andExpect(jsonPath("$.birthYear").isEmpty());
    }

    @Test
    void aBirthYearOutOfRangeIsRefusedOnItsField() throws Exception {
        String email = email();
        MockHttpSession session = register("Андрій", email);
        int current = java.time.Year.now(BirthYear.ZONE).getValue();
        int tooYoung = current - BirthYear.MIN_AGE + 1;
        int tooOld = current - BirthYear.MAX_AGE - 1;

        for (String year : new String[] {String.valueOf(tooOld), String.valueOf(tooYoung)}) {
            profileWithBirthYear(session, email, year)
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.error.code").value("VALIDATION_FAILED"))
                .andExpect(jsonPath("$.error.fields.birthYear").value("VALIDATION_FAILED"));
        }
        // Not a number at all: the JSON can't be read (the form always sends a number or null).
        profileWithBirthYear(session, email, "\"19x0\"")
            .andExpect(status().isBadRequest())
            .andExpect(jsonPath("$.error.code").value("VALIDATION_FAILED"));
        profileWithBirthYear(session, email, String.valueOf(tooYoung - 1)).andExpect(status().isOk());
        profileWithBirthYear(session, email, String.valueOf(tooOld + 1)).andExpect(status().isOk());
    }

    @Test
    void theDatabaseRefusesAnImpossibleBirthYear() {
        // The coarse CHECK of the migration (the moving bound is the service's): a year the
        // validation would never let through still can't be stored.
        var jdbc = org.springframework.jdbc.core.simple.JdbcClient.create(dataSource);
        org.assertj.core.api.Assertions.assertThatThrownBy(() -> jdbc.sql("""
                INSERT INTO buyer_accounts (email, password_hash, display_name, birth_year)
                VALUES (:email, 'x', 'Тест', 1800)
                """).param("email", email()).update())
            .isInstanceOf(org.springframework.dao.DataIntegrityViolationException.class);
    }

    // ---------- helpers ----------

    /** PATCH with the name and email unchanged and {@code birthYear} as raw JSON. */
    private ResultActions profileWithBirthYear(MockHttpSession session, String email, String birthYearJson)
            throws Exception {
        return mvc.perform(patch("/api/me/profile").session(session).with(csrf())
            .contentType(MediaType.APPLICATION_JSON)
            .content("{\"name\":\"Тест\",\"email\":" + json(email) + ",\"phone\":null,\"birthYear\":"
                + birthYearJson + ",\"currentPassword\":null}"));
    }

    private ResultActions profile(MockHttpSession session, String name, String email, String phone,
            String currentPassword) throws Exception {
        return mvc.perform(patch("/api/me/profile").session(session).with(csrf())
            .contentType(MediaType.APPLICATION_JSON)
            .content("{\"name\":" + json(name) + ",\"email\":" + json(email) + ",\"phone\":" + json(phone)
                + ",\"currentPassword\":" + json(currentPassword) + "}"));
    }

    private ResultActions password(MockHttpSession session, String current, String next) throws Exception {
        return mvc.perform(post("/api/me/password").session(session).with(csrf())
            .contentType(MediaType.APPLICATION_JSON)
            .content("{\"currentPassword\":" + json(current) + ",\"newPassword\":" + json(next) + "}"));
    }

    private MockHttpSession register(String name, String login) throws Exception {
        return session(mvc.perform(post("/api/buyer/register").with(csrf())
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"name\":\"" + name + "\",\"login\":\"" + login + "\",\"password\":\"" + PASSWORD + "\"}"))
            .andExpect(status().isCreated()));
    }

    private ResultActions login(String name, String login, String password) throws Exception {
        return mvc.perform(post("/api/buyer/login").with(csrf())
            .contentType(MediaType.APPLICATION_JSON)
            .content("{\"name\":\"" + name + "\",\"login\":\"" + login + "\",\"password\":\"" + password + "\"}"));
    }

    private static MockHttpSession session(ResultActions result) {
        return (MockHttpSession) result.andReturn().getRequest().getSession(false);
    }

    private static String json(String value) {
        return value == null ? "null" : "\"" + value + "\"";
    }

    private static String email() {
        return "p-" + UUID.randomUUID().toString().substring(0, 8) + "@example.com";
    }

    private static String digits() {
        return String.valueOf(100_000_000L + (long) (Math.random() * 899_999_999L)).substring(0, 9);
    }
}
