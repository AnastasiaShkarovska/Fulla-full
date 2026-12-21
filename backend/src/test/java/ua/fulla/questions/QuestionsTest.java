package ua.fulla.questions;

import static io.zonky.test.db.AutoConfigureEmbeddedDatabase.DatabaseProvider.ZONKY;
import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.csrf;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.content;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.jayway.jsonpath.JsonPath;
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
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.ResultActions;

/**
 * «Запитати бренд» (ADR-0035): the thread's states, access (another account's thread is 404 —
 * IDOR), the hourly limit, plain text without HTML, privacy (no public Q&A: a question is seen
 * only by its buyer, the product's brand and the administrator), the 24-hour highlight, reports
 * and the administrator's decision.
 */
@SpringBootTest
@AutoConfigureMockMvc
@AutoConfigureEmbeddedDatabase(provider = ZONKY)
class QuestionsTest {

    @Autowired
    MockMvc mvc;

    @Autowired
    JdbcClient jdbc;

    @Autowired
    PasswordEncoder encoder;

    MockHttpSession brand;
    UUID brandId;
    UUID product;

    @BeforeEach
    void aBrandWithAPublishedProduct() throws Exception {
        var result = mvc.perform(post("/api/brand/register").with(csrf()).contentType(MediaType.APPLICATION_JSON)
                .content("{\"email\":\"qa-" + UUID.randomUUID() + "@gmail.com\",\"password\":\"secret-123\","
                    + "\"contactName\":\"Olena\",\"name\":\"Lileya\",\"websiteUrl\":\"https://q"
                    + UUID.randomUUID().toString().substring(0, 8) + ".ua\"}"))
            .andExpect(status().isCreated())
            .andReturn();
        brand = (MockHttpSession) result.getRequest().getSession(false);
        brandId = UUID.fromString(JsonPath.read(result.getResponse().getContentAsString(), "$.brandId"));
        product = product(brandId, "Светр оверсайз");
    }

    @Test
    void aBuyerAsksAndTheBrandAnswersInAThread() throws Exception {
        MockHttpSession olena = buyer("Олена Коваль");
        String id = ask(olena, product, "SIZE", "  Який заміт грудей у розмірі M?  ")
            .andExpect(status().isCreated())
            .andExpect(jsonPath("$.status").value("OPEN"))
            .andExpect(jsonPath("$.topic").value("SIZE"))
            .andExpect(jsonPath("$.isPublic").doesNotExist())
            .andExpect(jsonPath("$.canReply").value(true))
            .andExpect(jsonPath("$.product.id").value(product.toString()))
            .andExpect(jsonPath("$.product.name").value("Светр оверсайз"))
            .andExpect(jsonPath("$.product.brandName").value("Lileya"))
            .andExpect(jsonPath("$.product.priceUah").value(1200))
            .andExpect(jsonPath("$.messages[0].author").value("BUYER"))
            .andExpect(jsonPath("$.messages[0].text").value("Який заміт грудей у розмірі M?"))
            .andExpect(jsonPath("$.messages[0].mine").value(true))
            .andReturn().getResponse().getContentAsString().transform(body -> JsonPath.read(body, "$.id"));

        // The brand sees it under «Нові», with the buyer as «Олена К.», and the menu badge.
        mvc.perform(get("/api/cabinet/questions").session(brand))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$[0].id").value(id))
            .andExpect(jsonPath("$[0].askedBy").value("Олена К."))
            .andExpect(jsonPath("$[0].unread").value(true))
            .andExpect(jsonPath("$[0].overdue").value(false))
            .andExpect(jsonPath("$[0].lastAuthor").value("BUYER"));
        mvc.perform(get("/api/cabinet/questions/counts").session(brand))
            .andExpect(jsonPath("$.open").value(1))
            .andExpect(jsonPath("$.answered").value(0));

        answer(brand, id, "Обхват грудей 104 см.")
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.status").value("ANSWERED"))
            .andExpect(jsonPath("$.messages[1].author").value("BRAND"))
            .andExpect(jsonPath("$.messages[1].mine").value(true))
            .andExpect(jsonPath("$.messages[0].mine").value(false));

        // The buyer's badge: one unread answer, gone once the thread is opened.
        mvc.perform(get("/api/questions/unread-count").session(olena)).andExpect(jsonPath("$.count").value(1));
        mvc.perform(get("/api/questions").session(olena))
            .andExpect(jsonPath("$[0].unread").value(true))
            .andExpect(jsonPath("$[0].lastMessage").value("Обхват грудей 104 см."))
            .andExpect(jsonPath("$[0].messagesCount").value(2));
        mvc.perform(get("/api/questions/" + id).session(olena))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.messages.length()").value(2));
        mvc.perform(get("/api/questions/unread-count").session(olena)).andExpect(jsonPath("$.count").value(0));

        // Writing again opens it again; «Закрити» ends it for both.
        write(olena, id, "А довжина рукава?").andExpect(status().isOk()).andExpect(jsonPath("$.status").value("OPEN"));
        mvc.perform(post("/api/cabinet/questions/" + id + "/close").session(brand).with(csrf()))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.status").value("CLOSED"))
            .andExpect(jsonPath("$.canReply").value(false));
        write(olena, id, "Ще одне").andExpect(status().isConflict())
            .andExpect(jsonPath("$.error.code").value("INVALID_STATE"));
        answer(brand, id, "Ще одне").andExpect(status().isConflict());
        mvc.perform(get("/api/cabinet/questions?filter=CLOSED").session(brand))
            .andExpect(jsonPath("$[0].id").value(id));
        mvc.perform(get("/api/cabinet/questions?filter=SOMETHING").session(brand))
            .andExpect(status().isBadRequest());
    }

    @Test
    void anotherAccountsThreadIsNotFound() throws Exception {
        MockHttpSession olena = buyer("Олена");
        MockHttpSession marko = buyer("Марко");
        String id = idOf(ask(olena, product, "STOCK", "Є в наявності?"));
        String message = JsonPath.read(mvc.perform(get("/api/questions/" + id).session(olena))
            .andReturn().getResponse().getContentAsString(), "$.messages[0].id");

        // Another buyer: not found, not forbidden (Q-04).
        mvc.perform(get("/api/questions/" + id).session(marko)).andExpect(status().isNotFound())
            .andExpect(jsonPath("$.error.code").value("NOT_FOUND"));
        write(marko, id, "Привіт").andExpect(status().isNotFound());
        mvc.perform(get("/api/questions").session(marko)).andExpect(jsonPath("$").isEmpty());
        report(marko, "/api/questions", message).andExpect(status().isNotFound());

        // Another brand: not found either.
        MockHttpSession other = otherBrand();
        mvc.perform(get("/api/cabinet/questions/" + id).session(other)).andExpect(status().isNotFound());
        answer(other, id, "Так").andExpect(status().isNotFound());
        mvc.perform(post("/api/cabinet/questions/" + id + "/close").session(other).with(csrf()))
            .andExpect(status().isNotFound());
        mvc.perform(get("/api/cabinet/questions").session(other)).andExpect(jsonPath("$").isEmpty());

        // Unknown IDs are the same 404.
        mvc.perform(get("/api/questions/" + UUID.randomUUID()).session(olena)).andExpect(status().isNotFound());

        // Wrong account type and no session.
        mvc.perform(get("/api/questions").session(brand)).andExpect(status().isForbidden());
        mvc.perform(get("/api/cabinet/questions").session(olena)).andExpect(status().isForbidden());
        mvc.perform(get("/api/questions")).andExpect(status().isUnauthorized());
        mvc.perform(post("/api/questions").with(csrf()).contentType(MediaType.APPLICATION_JSON)
                .content(body(product, "SIZE", "x")))
            .andExpect(status().isUnauthorized());
        // CSRF is on.
        mvc.perform(post("/api/questions").session(olena).contentType(MediaType.APPLICATION_JSON)
                .content(body(product, "SIZE", "x")))
            .andExpect(status().isForbidden());
    }

    @Test
    void theRulesOfAQuestionAndTheHourlyLimit() throws Exception {
        MockHttpSession buyer = buyer("Ірина");
        ask(buyer, product, "COLOUR", "Текст").andExpect(status().isBadRequest())
            .andExpect(jsonPath("$.error.fields.topic").value("VALIDATION_FAILED"));
        ask(buyer, product, "SIZE", "   ").andExpect(status().isBadRequest())
            .andExpect(jsonPath("$.error.fields.text").value("VALIDATION_FAILED"));
        ask(buyer, product, "SIZE", "a".repeat(1001)).andExpect(status().isBadRequest());
        ask(buyer, UUID.randomUUID(), "SIZE", "Текст").andExpect(status().isNotFound());
        UUID draft = product(brandId, "Чернетка");
        jdbc.sql("UPDATE products SET status = 'draft', published_at = NULL WHERE id = :id").param("id", draft)
            .update();
        ask(buyer, draft, "SIZE", "Текст").andExpect(status().isNotFound());

        // 5 new questions an hour, the 6th is refused.
        ask(buyer, product, "SIZE", "a".repeat(1000)).andExpect(status().isCreated());
        for (int i = 2; i <= 5; i++) {
            ask(buyer, product, "OTHER", "Питання " + i).andExpect(status().isCreated());
        }
        ask(buyer, product, "OTHER", "Шосте").andExpect(status().isTooManyRequests())
            .andExpect(jsonPath("$.error.code").value("TOO_MANY_REQUESTS"));
        // Another buyer is not limited by it.
        ask(buyer("Інший"), product, "OTHER", "Моє перше").andExpect(status().isCreated());
    }

    @Test
    void textIsPlainTextNeverHtml() throws Exception {
        MockHttpSession buyer = buyer("Олена");
        String html = "<script>alert('x')</script><b>жирний</b> & https://example.com +380501234567";
        String id = idOf(ask(buyer, product, "OTHER", html + "\u0000\u0007"));
        // Stored and returned as the same characters (control characters removed), as JSON only:
        // the page renders it as text. Links and phone numbers are kept.
        mvc.perform(get("/api/questions/" + id).session(buyer))
            .andExpect(content().contentTypeCompatibleWith(MediaType.APPLICATION_JSON))
            .andExpect(jsonPath("$.messages[0].text").value(html));
        assertThat(jdbc.sql("SELECT text FROM question_messages WHERE question_id = :q")
            .param("q", UUID.fromString(id)).query(String.class).single()).isEqualTo(html);
    }

    @Test
    void questionsArePrivateBetweenTheBuyerAndTheBrand() throws Exception {
        MockHttpSession olena = buyer("Олена Коваль");
        // Only the text: the topic is optional (OTHER).
        String id = idOf(mvc.perform(post("/api/questions").session(olena).with(csrf())
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"productId\":\"" + product + "\",\"text\":\"Який склад?\"}")));
        mvc.perform(get("/api/questions/" + id).session(olena)).andExpect(jsonPath("$.topic").value("OTHER"));

        // The brand of the product answers; the author sees the answer.
        answer(brand, id, "100% вовна.").andExpect(status().isOk())
            .andExpect(jsonPath("$.status").value("ANSWERED"));
        mvc.perform(get("/api/questions").session(olena))
            .andExpect(jsonPath("$[0].id").value(id))
            .andExpect(jsonPath("$[0].lastMessage").value("100% вовна."))
            .andExpect(jsonPath("$[0].unread").value(true));
        mvc.perform(get("/api/questions/" + id).session(olena))
            .andExpect(jsonPath("$.messages[1].author").value("BRAND"))
            .andExpect(jsonPath("$.messages[1].text").value("100% вовна."));

        // The brand's list: the buyer by first name and initial, never the e-mail or phone.
        String list = mvc.perform(get("/api/cabinet/questions?filter=ANSWERED").session(brand))
            .andExpect(jsonPath("$[0].askedBy").value("Олена К."))
            .andReturn().getResponse().getContentAsString();
        assertThat(list).doesNotContain("@example.com").doesNotContain("Коваль");

        // No public list: the old endpoint and the «Показати всім» switch are gone.
        mvc.perform(get("/api/products/" + product + "/qa")).andExpect(status().isNotFound());
        mvc.perform(get("/api/products/" + product + "/qa").session(olena)).andExpect(status().isNotFound());
        mvc.perform(put("/api/cabinet/questions/" + id + "/public").session(brand).with(csrf())
                .contentType(MediaType.APPLICATION_JSON).content("{\"isPublic\":true}"))
            .andExpect(status().is4xxClientError());
        assertThat(jdbc.sql("SELECT is_public FROM product_questions WHERE id = :id")
            .param("id", UUID.fromString(id)).query(Boolean.class).single()).isFalse();

        // Another buyer and another brand see nothing of it (404, Q-04); a guest must log in.
        MockHttpSession marko = buyer("Марко");
        mvc.perform(get("/api/questions/" + id).session(marko)).andExpect(status().isNotFound());
        mvc.perform(get("/api/questions").session(marko)).andExpect(jsonPath("$").isEmpty());
        MockHttpSession other = otherBrand();
        mvc.perform(get("/api/cabinet/questions/" + id).session(other)).andExpect(status().isNotFound());
        mvc.perform(get("/api/cabinet/questions?filter=ANSWERED").session(other)).andExpect(jsonPath("$").isEmpty());
        answer(other, id, "Не ваше").andExpect(status().isNotFound());
        mvc.perform(get("/api/questions/" + id)).andExpect(status().isUnauthorized());
        mvc.perform(get("/api/cabinet/questions/" + id)).andExpect(status().isUnauthorized());
    }

    @Test
    void theMigrationMadeEveryExistingQuestionPrivate() {
        // V20270111_1200 ran on start: no thread is public, and no thread was removed by it.
        assertThat(jdbc.sql("SELECT count(*) FROM product_questions WHERE is_public").query(Integer.class).single())
            .isZero();
        assertThat(jdbc.sql("SELECT count(*) FROM flyway_schema_history WHERE version = '20270111.1200' AND success")
            .query(Integer.class).single()).isEqualTo(1);
    }

    @Test
    void aQuestionWaitingOver24HoursIsHighlightedAndFirst() throws Exception {
        MockHttpSession buyer = buyer("Олена");
        String fresh = idOf(ask(buyer, product, "SIZE", "Нове"));
        String old = idOf(ask(buyer, product, "SIZE", "Давнє"));
        jdbc.sql("UPDATE product_questions SET waiting_since = now() - interval '25 hours' WHERE id = :id")
            .param("id", UUID.fromString(old)).update();

        mvc.perform(get("/api/cabinet/questions").session(brand))
            .andExpect(jsonPath("$[0].id").value(old))
            .andExpect(jsonPath("$[0].overdue").value(true))
            .andExpect(jsonPath("$[1].id").value(fresh))
            .andExpect(jsonPath("$[1].overdue").value(false));
        mvc.perform(get("/api/cabinet/questions/counts").session(brand)).andExpect(jsonPath("$.overdue").value(1));
        // Answered: no longer waiting.
        answer(brand, old, "Відповідь").andExpect(jsonPath("$.overdue").value(false));
        mvc.perform(get("/api/cabinet/questions/counts").session(brand)).andExpect(jsonPath("$.overdue").value(0));
    }

    @Test
    void reportsGoToTheAdministratorWhoHidesOrDismisses() throws Exception {
        MockHttpSession olena = buyer("Олена");
        String id = idOf(ask(olena, product, "OTHER", "Питання"));
        String thread = answer(brand, id, "Погана відповідь").andReturn().getResponse().getContentAsString();
        String buyerMessage = JsonPath.read(thread, "$.messages[0].id");
        String brandMessage = JsonPath.read(thread, "$.messages[1].id");

        // Only the other side's message; twice is one report.
        report(olena, "/api/questions", buyerMessage).andExpect(status().isBadRequest());
        report(olena, "/api/questions", brandMessage).andExpect(status().isNoContent());
        report(olena, "/api/questions", brandMessage).andExpect(status().isNoContent());
        report(brand, "/api/cabinet/questions", buyerMessage).andExpect(status().isNoContent());
        mvc.perform(get("/api/questions/" + id).session(olena))
            .andExpect(jsonPath("$.messages[1].reportedByMe").value(true));

        // Not for buyers or brands.
        mvc.perform(get("/api/admin/question-reports").session(olena)).andExpect(status().isForbidden());
        mvc.perform(get("/api/admin/question-reports").session(brand)).andExpect(status().isForbidden());

        MockHttpSession admin = admin();
        String reports = mvc.perform(get("/api/admin/question-reports?status=OPEN").session(admin))
            .andExpect(status().isOk())
            .andReturn().getResponse().getContentAsString();
        String brandReport = JsonPath.<java.util.List<String>>read(reports,
            "$[?(@.message.id == '" + brandMessage + "')].id").get(0);
        String buyerReport = JsonPath.<java.util.List<String>>read(reports,
            "$[?(@.message.id == '" + buyerMessage + "')].id").get(0);
        mvc.perform(get("/api/admin/question-reports?status=OPEN").session(admin))
            .andExpect(jsonPath("$[?(@.id == '" + brandReport + "')].message.text").value("Погана відповідь"))
            .andExpect(jsonPath("$[?(@.id == '" + brandReport + "')].reporterType").value("BUYER"))
            .andExpect(jsonPath("$[?(@.id == '" + brandReport + "')].brandName").value("Lileya"))
            .andExpect(jsonPath("$[?(@.id == '" + brandReport + "')].productName").value("Светр оверсайз"));

        resolve(admin, buyerReport, "DISMISS").andExpect(status().isNoContent());
        resolve(admin, buyerReport, "DISMISS").andExpect(status().isConflict());
        resolve(admin, brandReport, "DELETE").andExpect(status().isBadRequest());
        resolve(admin, UUID.randomUUID().toString(), "HIDE").andExpect(status().isNotFound());
        resolve(admin, brandReport, "HIDE").andExpect(status().isNoContent());

        // Hidden for both sides.
        mvc.perform(get("/api/questions/" + id).session(olena))
            .andExpect(jsonPath("$.messages[1].hidden").value(true))
            .andExpect(jsonPath("$.messages[1].text").doesNotExist());
        mvc.perform(get("/api/admin/question-reports?status=RESOLVED").session(admin))
            .andExpect(jsonPath("$[?(@.id == '" + brandReport + "')].resolution").value("HIDDEN"));
    }

    /* ---------- Helpers ---------- */

    private ResultActions ask(MockHttpSession buyer, UUID productId, String topic, String text) throws Exception {
        return mvc.perform(post("/api/questions").session(buyer).with(csrf())
            .contentType(MediaType.APPLICATION_JSON).content(body(productId, topic, text)));
    }

    private static String body(UUID productId, String topic, String text) {
        return "{\"productId\":\"" + productId + "\",\"topic\":\"" + topic + "\",\"text\":" + json(text) + "}";
    }

    private ResultActions write(MockHttpSession buyer, String id, String text) throws Exception {
        return mvc.perform(post("/api/questions/" + id + "/messages").session(buyer).with(csrf())
            .contentType(MediaType.APPLICATION_JSON).content("{\"text\":" + json(text) + "}"));
    }

    private ResultActions answer(MockHttpSession brandSession, String id, String text) throws Exception {
        return mvc.perform(post("/api/cabinet/questions/" + id + "/messages").session(brandSession).with(csrf())
            .contentType(MediaType.APPLICATION_JSON).content("{\"text\":" + json(text) + "}"));
    }

    private ResultActions report(MockHttpSession session, String base, String messageId) throws Exception {
        return mvc.perform(post(base + "/messages/" + messageId + "/report").session(session).with(csrf())
            .contentType(MediaType.APPLICATION_JSON).content("{\"reason\":\"Образа\"}"));
    }

    private ResultActions resolve(MockHttpSession admin, String reportId, String action) throws Exception {
        return mvc.perform(post("/api/admin/question-reports/" + reportId + "/resolve").session(admin).with(csrf())
            .contentType(MediaType.APPLICATION_JSON).content("{\"action\":\"" + action + "\"}"));
    }

    private static String idOf(ResultActions created) throws Exception {
        return JsonPath.read(created.andExpect(status().isCreated()).andReturn().getResponse().getContentAsString(),
            "$.id");
    }

    /** A JSON string literal (quotes, backslashes and control characters escaped). */
    private static String json(String text) {
        StringBuilder out = new StringBuilder("\"");
        for (char c : text.toCharArray()) {
            switch (c) {
                case '"' -> out.append("\\\"");
                case '\\' -> out.append("\\\\");
                default -> {
                    if (c < 0x20) {
                        out.append(String.format("\\u%04x", (int) c));
                    } else {
                        out.append(c);
                    }
                }
            }
        }
        return out.append('"').toString();
    }

    private UUID product(UUID brand, String name) {
        return jdbc.sql("""
                INSERT INTO products (brand_id, name, price_uah, photo_url, product_url, status, published_at)
                VALUES (:brand, :name, 1200, 'https://cdn.example.com/p.jpg', 'https://shop.example.com/p',
                        'published', now())
                RETURNING id
                """).param("brand", brand).param("name", name).query(UUID.class).single();
    }

    private MockHttpSession buyer(String name) throws Exception {
        String email = "qa-" + UUID.randomUUID() + "@example.com";
        MockHttpSession session = (MockHttpSession) mvc.perform(post("/api/buyer/register").with(csrf())
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"name\":" + json(name) + ",\"login\":\"" + email + "\",\"password\":\"secret-123\"}"))
            .andExpect(status().isCreated())
            .andReturn().getRequest().getSession(false);
        return session;
    }

    private MockHttpSession otherBrand() throws Exception {
        return (MockHttpSession) mvc.perform(post("/api/brand/register").with(csrf())
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"email\":\"other-" + UUID.randomUUID() + "@gmail.com\",\"password\":\"secret-123\","
                    + "\"contactName\":\"Ira\",\"name\":\"Other\",\"websiteUrl\":\"https://o"
                    + UUID.randomUUID().toString().substring(0, 8) + ".ua\"}"))
            .andExpect(status().isCreated())
            .andReturn().getRequest().getSession(false);
    }

    private MockHttpSession admin() throws Exception {
        String email = "admin-" + UUID.randomUUID() + "@fulla.example";
        String password = "a-long-admin-passphrase";
        jdbc.sql("INSERT INTO admin_accounts (email, password_hash) VALUES (:e, :h)")
            .param("e", email).param("h", encoder.encode(password)).update();
        return (MockHttpSession) mvc.perform(post("/api/admin/login").with(csrf())
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"email\":\"" + email + "\",\"password\":\"" + password + "\"}"))
            .andExpect(status().isOk())
            .andReturn().getRequest().getSession();
    }
}
