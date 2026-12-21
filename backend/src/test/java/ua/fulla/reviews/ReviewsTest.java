package ua.fulla.reviews;

import static io.zonky.test.db.AutoConfigureEmbeddedDatabase.DatabaseProvider.ZONKY;
import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.csrf;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.jayway.jsonpath.JsonPath;
import io.zonky.test.db.AutoConfigureEmbeddedDatabase;
import java.util.List;
import java.util.UUID;
import java.util.concurrent.ThreadLocalRandom;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.http.MediaType;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.mock.web.MockHttpSession;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.ResultActions;

/**
 * Product reviews: only a buyer who received the product writes one (tied to the order line,
 * «Покупка підтверджена»), one per product, «що я можу оцінити», the swear-word filter,
 * the rate limit and the brand's cabinet (only its own products, reply, report, «нове», hints). The
 * stars on the feed's cards: feed/FeedCardReviewsTest.
 */
@SpringBootTest
@AutoConfigureMockMvc
@AutoConfigureEmbeddedDatabase(provider = ZONKY)
class ReviewsTest {

    @Autowired
    MockMvc mvc;

    @Autowired
    JdbcClient jdbc;

    @Autowired
    org.springframework.transaction.PlatformTransactionManager transactions;

    MockHttpSession brand;
    UUID brandId;
    UUID product;

    @BeforeEach
    void aBrandWithAPublishedProduct() throws Exception {
        var result = mvc.perform(post("/api/brand/register").with(csrf()).contentType(MediaType.APPLICATION_JSON)
                .content("{\"email\":\"rev-" + UUID.randomUUID() + "@gmail.com\",\"password\":\"secret-123\","
                    + "\"contactName\":\"Olena\",\"name\":\"Lileya\",\"websiteUrl\":\"https://r"
                    + UUID.randomUUID().toString().substring(0, 8) + ".ua\"}"))
            .andExpect(status().isCreated())
            .andReturn();
        brand = (MockHttpSession) result.getRequest().getSession(false);
        brandId = UUID.fromString(JsonPath.read(result.getResponse().getContentAsString(), "$.brandId"));
        product = product(brandId, "Светр оверсайз");
    }

    @Test
    void aGuestReadsButOnlyABuyerWritesWithCsrf() throws Exception {
        mvc.perform(get("/api/products/" + product + "/reviews"))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.summary.count").value(0))
            .andExpect(jsonPath("$.summary.average").doesNotExist())
            .andExpect(jsonPath("$.summary.fit.TRUE_TO_SIZE").value(0))
            .andExpect(jsonPath("$.items").isEmpty())
            .andExpect(jsonPath("$.nextCursor").doesNotExist());
        mvc.perform(put("/api/products/" + product + "/reviews/mine").with(csrf())
                .contentType(MediaType.APPLICATION_JSON).content(review(5, "Гарний")))
            .andExpect(status().isUnauthorized());
        mvc.perform(put("/api/products/" + product + "/reviews/mine").session(buyer("Олена"))
                .contentType(MediaType.APPLICATION_JSON).content(review(5, "Гарний")))
            .andExpect(status().isForbidden());
        // A brand session is not a buyer.
        write(brand, product, review(5, "Гарний")).andExpect(status().isForbidden());
    }

    @Test
    void oneReviewPerBuyerAndProductCreatedThenUpdated() throws Exception {
        MockHttpSession olena = received("Олена Коваль", product);
        write(olena, product, "{\"rating\":4,\"text\":\"  Теплий і м'який  \",\"fit\":\"RUNS_SMALL\"}")
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.author").value("Олена"))
            .andExpect(jsonPath("$.rating").value(4))
            .andExpect(jsonPath("$.text").value("Теплий і м'який"))
            .andExpect(jsonPath("$.sizeLabel").value("M"))
            .andExpect(jsonPath("$.fit").value("RUNS_SMALL"))
            .andExpect(jsonPath("$.verifiedPurchase").value(true))
            .andExpect(jsonPath("$.mine").value(true));
        write(olena, product, review(2, "Передумала")).andExpect(status().isOk());

        assertThat(jdbc.sql("SELECT count(*) FROM product_reviews WHERE product_id = :p").param("p", product)
            .query(Integer.class).single()).isEqualTo(1);
        mvc.perform(get("/api/products/" + product + "/reviews").session(olena))
            .andExpect(jsonPath("$.summary.count").value(1))
            .andExpect(jsonPath("$.summary.average").value(2.0))
            .andExpect(jsonPath("$.items[0].text").value("Передумала"))
            .andExpect(jsonPath("$.items[0].fit").doesNotExist())
            .andExpect(jsonPath("$.items[0].mine").value(true));
        // Someone else sees it, not as theirs; a guest too.
        mvc.perform(get("/api/products/" + product + "/reviews").session(buyer("Марко")))
            .andExpect(jsonPath("$.items[0].mine").value(false));
        mvc.perform(get("/api/products/" + product + "/reviews/mine").session(olena))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.rating").value(2));

        // «Видалити»: gone from the list; a new write brings it back.
        mvc.perform(delete("/api/products/" + product + "/reviews/mine").session(olena).with(csrf()))
            .andExpect(status().isNoContent());
        mvc.perform(get("/api/products/" + product + "/reviews")).andExpect(jsonPath("$.summary.count").value(0));
        mvc.perform(get("/api/products/" + product + "/reviews/mine").session(olena))
            .andExpect(status().isNotFound())
            .andExpect(jsonPath("$.error.code").value("NOT_FOUND"));
        mvc.perform(delete("/api/products/" + product + "/reviews/mine").session(olena).with(csrf()))
            .andExpect(status().isNotFound());
        write(olena, product, review(5, "Таки гарний")).andExpect(status().isOk());
        mvc.perform(get("/api/products/" + product + "/reviews")).andExpect(jsonPath("$.summary.count").value(1));
    }

    @Test
    void theRulesOfAReview() throws Exception {
        MockHttpSession buyer = received("Олена", product);
        write(buyer, product, review(0, "Гарний")).andExpect(status().isBadRequest())
            .andExpect(jsonPath("$.error.fields.rating").value("VALIDATION_FAILED"));
        write(buyer, product, review(6, "Гарний")).andExpect(status().isBadRequest());
        write(buyer, product, review(5, "   ")).andExpect(status().isBadRequest())
            .andExpect(jsonPath("$.error.fields.text").value("VALIDATION_FAILED"));
        write(buyer, product, review(5, "a".repeat(1001))).andExpect(status().isBadRequest());
        write(buyer, product, review(5, "a".repeat(1000))).andExpect(status().isOk());
        write(buyer, product, "{\"rating\":5,\"text\":\"ok\",\"fit\":\"TIGHT\"}").andExpect(status().isBadRequest())
            .andExpect(jsonPath("$.error.fields.fit").value("VALIDATION_FAILED"));
        write(buyer, UUID.randomUUID(), review(5, "ok")).andExpect(status().isNotFound());
        UUID draft = product(brandId, "Чернетка");
        jdbc.sql("UPDATE products SET status = 'draft', published_at = NULL WHERE id = :id").param("id", draft).update();
        write(buyer, draft, review(5, "ok")).andExpect(status().isNotFound());
        mvc.perform(get("/api/products/" + product + "/reviews?sort=random")).andExpect(status().isBadRequest());
        mvc.perform(get("/api/products/" + product + "/reviews?cursor=x")).andExpect(status().isBadRequest());
    }

    @Test
    void aSwearWordIsRejectedButAnOrdinaryWordWithTheSameStartIsNot() throws Exception {
        MockHttpSession buyer = received("Олена", product);
        write(buyer, product, review(1, "Якась ХУЙня, а не светр")).andExpect(status().is(422))
            .andExpect(jsonPath("$.error.code").value("REVIEW_TEXT_REJECTED"))
            .andExpect(jsonPath("$.error.fields.text").value("REVIEW_TEXT_REJECTED"));
        write(buyer, product, review(1, "What a shitty sweater")).andExpect(status().is(422));
        // «сукня», «скласти» stay fine.
        write(buyer, product, review(5, "Як сукня, скласти легко")).andExpect(status().isOk());
    }

    @Test
    void atMostTenReviewsAnHour() throws Exception {
        MockHttpSession buyer = received("Олена", product);
        for (int i = 0; i < 10; i++) {
            UUID thing = product(brandId, "Річ " + i);
            order(buyerId(buyer), thing, "delivered");
            write(buyer, thing, review(5, "Добре")).andExpect(status().isOk());
        }
        write(buyer, product, review(5, "Добре")).andExpect(status().isTooManyRequests())
            .andExpect(jsonPath("$.error.code").value("TOO_MANY_REQUESTS"));
        // Older writes don't count.
        jdbc.sql("UPDATE product_reviews SET updated_at = now() - interval '2 hours' WHERE buyer_id = :b")
            .param("b", buyerId(buyer)).update();
        write(buyer, product, review(5, "Добре")).andExpect(status().isOk());
    }

    @Test
    void onlyABuyerWhoReceivedTheProductWritesAReview() throws Exception {
        // Never bought it: 403 REVIEW_NOT_PURCHASED.
        write(buyer("Ніна"), product, review(5, "Гарний")).andExpect(status().isForbidden())
            .andExpect(jsonPath("$.error.code").value("REVIEW_NOT_PURCHASED"));
        // Bought, but not received yet (new, confirmed, shipped) or cancelled: 403 too.
        for (String notReceived : List.of("new", "confirmed", "shipped", "cancelled")) {
            MockHttpSession waiting = buyer("Марко");
            order(buyerId(waiting), product, notReceived);
            write(waiting, product, review(4, "Ще чекаю")).andExpect(status().isForbidden())
                .andExpect(jsonPath("$.error.code").value("REVIEW_NOT_PURCHASED"));
        }
        // Bought another product only: 403.
        MockHttpSession other = received("Іра", product(brandId, "Інша річ"));
        write(other, product, review(5, "Гарний")).andExpect(status().isForbidden());
        assertThat(jdbc.sql("SELECT count(*) FROM product_reviews WHERE product_id = :p").param("p", product)
            .query(Integer.class).single()).isZero();

        // Received: the review is tied to the order line, with the purchased size.
        MockHttpSession olena = received("Олена Коваль", product);
        write(olena, product, review(5, "Купила")).andExpect(status().isOk())
            .andExpect(jsonPath("$.verifiedPurchase").value(true))
            .andExpect(jsonPath("$.sizeLabel").value("M"));
        UUID line = jdbc.sql("""
                SELECT oi.id FROM order_items oi JOIN brand_orders bo ON bo.id = oi.brand_order_id
                JOIN orders o ON o.id = bo.order_id WHERE o.buyer_id = :b AND oi.product_id = :p
                """).param("b", buyerId(olena)).param("p", product).query(UUID.class).single();
        assertThat(jdbc.sql("SELECT order_item_id FROM product_reviews WHERE product_id = :p")
            .param("p", product).query(UUID.class).single()).isEqualTo(line);
    }

    @Test
    void oneReviewPerPurchasedLineAndARepeatOrderChangesTheSameReview() throws Exception {
        MockHttpSession olena = received("Олена", product);
        write(olena, product, review(5, "Перший")).andExpect(status().isOk());
        write(olena, product, review(3, "Змінила думку")).andExpect(status().isOk());
        // A second received order of the same product: still the one review (no second one).
        order(buyerId(olena), product, "delivered");
        write(olena, product, review(4, "Купила ще раз")).andExpect(status().isOk());
        assertThat(jdbc.sql("SELECT count(*) FROM product_reviews WHERE product_id = :p").param("p", product)
            .query(Integer.class).single()).isEqualTo(1);
        // One order line carries at most one review (the unique index).
        UUID line = jdbc.sql("SELECT order_item_id FROM product_reviews WHERE product_id = :p")
            .param("p", product).query(UUID.class).single();
        MockHttpSession marko = buyer("Марко");
        assertThatThrownBy(() -> jdbc.sql("""
                INSERT INTO product_reviews (product_id, buyer_id, rating, text, verified_purchase, order_item_id)
                VALUES (:p, :b, 5, 'Чужа позиція', true, :line)
                """).param("p", product).param("b", buyerId(marko)).param("line", line).update())
            .isInstanceOf(DataIntegrityViolationException.class);
        // «Покупка підтверджена» is exactly «tied to an order line».
        assertThatThrownBy(() -> jdbc.sql("""
                INSERT INTO product_reviews (product_id, buyer_id, rating, text, verified_purchase)
                VALUES (:p, :b, 5, 'Без покупки', true)
                """).param("p", product).param("b", buyerId(marko)).update())
            .isInstanceOf(DataIntegrityViolationException.class);
    }

    @Test
    void anOlderReviewWithoutAPurchaseStaysUnmarkedAndMayBeChanged() throws Exception {
        MockHttpSession nina = buyer("Ніна");
        jdbc.sql("""
                INSERT INTO product_reviews (product_id, buyer_id, rating, text, size_label)
                VALUES (:p, :b, 4, 'Старий відгук', 'S')
                """).param("p", product).param("b", buyerId(nina)).update();
        write(nina, product, review(5, "Оновила")).andExpect(status().isOk())
            .andExpect(jsonPath("$.verifiedPurchase").value(false))
            .andExpect(jsonPath("$.sizeLabel").value("S"));
        // Once deleted, it needs a purchase like a new one.
        mvc.perform(delete("/api/products/" + product + "/reviews/mine").session(nina).with(csrf()))
            .andExpect(status().isNoContent());
        write(nina, product, review(5, "Знову")).andExpect(status().isForbidden())
            .andExpect(jsonPath("$.error.code").value("REVIEW_NOT_PURCHASED"));
        // After a received purchase: verified, with the purchased size.
        order(buyerId(nina), product, "delivered");
        write(nina, product, review(5, "Купила")).andExpect(status().isOk())
            .andExpect(jsonPath("$.verifiedPurchase").value(true))
            .andExpect(jsonPath("$.sizeLabel").value("M"));
    }

    @Test
    void thePublicListShowsVerifiedAndTheSizeButNothingOfTheOrder() throws Exception {
        write(received("Олена Коваль", product), product, review(5, "Купила")).andExpect(status().isOk());
        String body = mvc.perform(get("/api/products/" + product + "/reviews"))
            .andExpect(jsonPath("$.items[0].verifiedPurchase").value(true))
            .andExpect(jsonPath("$.items[0].sizeLabel").value("M"))
            .andExpect(jsonPath("$.items[0].author").value("Олена"))
            .andExpect(jsonPath("$.items[0].orderItemId").doesNotExist())
            .andExpect(jsonPath("$.items[0].orderNumber").doesNotExist())
            .andReturn().getResponse().getContentAsString();
        assertThat(body).doesNotContain("FUL-", "buyer@example.com", "+380", "Коваль", "Відділення", "buyerId");
    }

    @Test
    void theMigrationMarksOnlyTheOlderReviewsThatMatchAReceivedPurchase() throws Exception {
        MockHttpSession bought = buyer("Олена");
        MockHttpSession onTheWay = buyer("Марко");
        MockHttpSession never = buyer("Ніна");
        order(buyerId(bought), product, "delivered");
        order(buyerId(onTheWay), product, "shipped");
        String sql = new String(getClass().getResourceAsStream(
                "/db/migration/V20270113_1200__reviews_verified_purchase.sql").readAllBytes(),
            java.nio.charset.StandardCharsets.UTF_8);
        List<String> updates = java.util.Arrays.stream(sql.replaceAll("(?m)^\\s*--.*$", "").split(";"))
            .map(String::strip)
            .filter(statement -> statement.startsWith("UPDATE"))
            .toList();
        assertThat(updates).hasSize(3);
        new org.springframework.transaction.support.TransactionTemplate(transactions).executeWithoutResult(tx -> {
            // The reviews as they were before the migration (all three «Купила на FULLA» false/true).
            jdbc.sql("ALTER TABLE product_reviews DROP CONSTRAINT product_reviews_verified_item").update();
            for (MockHttpSession session : List.of(bought, onTheWay, never)) {
                try {
                    jdbc.sql("""
                            INSERT INTO product_reviews (product_id, buyer_id, rating, text, size_label, verified_purchase)
                            VALUES (:p, :b, 5, 'Старий', 'S', true)
                            """).param("p", product).param("b", buyerId(session)).update();
                } catch (Exception e) {
                    throw new IllegalStateException(e);
                }
            }
            updates.forEach(update -> jdbc.sql(update).update());
            var rows = jdbc.sql("""
                    SELECT b.display_name, r.verified_purchase, r.order_item_id IS NOT NULL AS tied, r.size_label
                    FROM product_reviews r JOIN buyer_accounts b ON b.id = r.buyer_id
                    WHERE r.product_id = :p ORDER BY b.display_name
                    """).param("p", product)
                .query((rs, n) -> rs.getString(1) + ":" + rs.getBoolean(2) + ":" + rs.getBoolean(3) + ":"
                    + rs.getString(4))
                .list();
            // None deleted; only the received purchase is verified, with the purchased size.
            assertThat(rows).containsExactly("Марко:false:false:S", "Ніна:false:false:S", "Олена:true:true:M");
            tx.setRollbackOnly();
        });
        assertThat(jdbc.sql("SELECT count(*) FROM product_reviews WHERE product_id = :p").param("p", product)
            .query(Integer.class).single()).isZero();
    }

    @Test
    void whatTheBuyerCanReview() throws Exception {
        mvc.perform(get("/api/me/reviewable")).andExpect(status().isUnauthorized());
        mvc.perform(get("/api/me/reviewable").session(brand)).andExpect(status().isForbidden());

        MockHttpSession olena = received("Олена", product);
        UUID dress = product(brandId, "Сукня");
        order(buyerId(olena), dress, "delivered");
        // A repeat order of the светр: asked once.
        order(buyerId(olena), product, "delivered");
        // Not received yet: not listed.
        order(buyerId(olena), product(brandId, "Штани"), "shipped");
        mvc.perform(get("/api/me/reviewable").session(olena))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.toReview.length()").value(2))
            .andExpect(jsonPath("$.toReview[*].productId").value(
                org.hamcrest.Matchers.containsInAnyOrder(product.toString(), dress.toString())))
            .andExpect(jsonPath("$.toReview[0].orderItemId").exists())
            .andExpect(jsonPath("$.toReview[0].orderNumber").value(org.hamcrest.Matchers.startsWith("FUL-")))
            .andExpect(jsonPath("$.toReview[0].sizeLabel").value("M"))
            .andExpect(jsonPath("$.toReview[0].rating").doesNotExist())
            .andExpect(jsonPath("$.reviewed").isEmpty());

        write(olena, product, review(4, "Добре")).andExpect(status().isOk());
        mvc.perform(get("/api/me/reviewable").session(olena))
            .andExpect(jsonPath("$.toReview.length()").value(1))
            .andExpect(jsonPath("$.toReview[0].productId").value(dress.toString()))
            // Both lines of the светр show «Ваш відгук ★★★★☆».
            .andExpect(jsonPath("$.reviewed.length()").value(2))
            .andExpect(jsonPath("$.reviewed[0].rating").value(4));
        // Another buyer sees only their own.
        mvc.perform(get("/api/me/reviewable").session(buyer("Марко")))
            .andExpect(jsonPath("$.toReview").isEmpty())
            .andExpect(jsonPath("$.reviewed").isEmpty());
    }

    @Test
    void sortAndPages() throws Exception {
        for (int i = 0; i < 12; i++) {
            write(received("Б" + i, product), product, review(1 + i % 5, "Відгук " + i)).andExpect(status().isOk());
        }
        String first = mvc.perform(get("/api/products/" + product + "/reviews?sort=best"))
            .andExpect(jsonPath("$.items.length()").value(10))
            .andExpect(jsonPath("$.items[0].rating").value(5))
            .andExpect(jsonPath("$.summary.count").value(12))
            .andExpect(jsonPath("$.nextCursor").value("10"))
            .andReturn().getResponse().getContentAsString();
        assertThat(first).isNotEmpty();
        mvc.perform(get("/api/products/" + product + "/reviews?sort=best&cursor=10"))
            .andExpect(jsonPath("$.items.length()").value(2))
            .andExpect(jsonPath("$.nextCursor").doesNotExist());
        mvc.perform(get("/api/products/" + product + "/reviews?sort=worst"))
            .andExpect(jsonPath("$.items[0].rating").value(1));
        mvc.perform(get("/api/products/" + product + "/reviews"))
            .andExpect(jsonPath("$.items[0].text").value("Відгук 11"));
    }

    @Test
    void theBrandSeesOnlyItsOwnAndAnswers() throws Exception {
        MockHttpSession olena = received("Олена", product);
        String id = reviewId(write(olena, product, "{\"rating\":2,\"text\":\"Маломірить\",\"fit\":\"RUNS_SMALL\"}"));

        // Another brand: nothing, and 404 on its review.
        MockHttpSession other = otherBrand();
        mvc.perform(get("/api/brand/reviews").session(other))
            .andExpect(jsonPath("$.items").isEmpty())
            .andExpect(jsonPath("$.stats.count").value(0));
        mvc.perform(put("/api/brand/reviews/" + id + "/reply").session(other).with(csrf())
                .contentType(MediaType.APPLICATION_JSON).content("{\"text\":\"Ні\"}"))
            .andExpect(status().isNotFound());
        mvc.perform(post("/api/brand/reviews/" + id + "/report").session(other).with(csrf()))
            .andExpect(status().isNotFound());
        // A buyer can't use the cabinet.
        mvc.perform(get("/api/brand/reviews").session(olena)).andExpect(status().isForbidden());

        mvc.perform(get("/api/brand/reviews").session(brand))
            .andExpect(jsonPath("$.items[0].id").value(id))
            .andExpect(jsonPath("$.items[0].productId").value(product.toString()))
            .andExpect(jsonPath("$.items[0].productName").value("Светр оверсайз"))
            .andExpect(jsonPath("$.items[0].productPhotoUrl").value("https://cdn.example.com/p.jpg"))
            .andExpect(jsonPath("$.items[0].author").value("Олена"))
            .andExpect(jsonPath("$.items[0].isNew").value(true))
            .andExpect(jsonPath("$.stats.average").value(2.0))
            .andExpect(jsonPath("$.stats.count").value(1))
            .andExpect(jsonPath("$.stats.new").value(1))
            .andExpect(jsonPath("$.stats.unanswered").value(1));
        mvc.perform(get("/api/brand/reviews/new-count").session(brand)).andExpect(jsonPath("$.count").value(1));

        mvc.perform(put("/api/brand/reviews/" + id + "/reply").session(brand).with(csrf())
                .contentType(MediaType.APPLICATION_JSON).content("{\"text\":\"  Дякуємо! Беріть на розмір більше  \"}"))
            .andExpect(status().isNoContent());
        mvc.perform(get("/api/products/" + product + "/reviews"))
            .andExpect(jsonPath("$.items[0].brandReply").value("Дякуємо! Беріть на розмір більше"))
            .andExpect(jsonPath("$.items[0].brandRepliedAt").exists());
        mvc.perform(get("/api/brand/reviews?filter=unanswered").session(brand)).andExpect(jsonPath("$.items").isEmpty());
        // Answering it also made it seen.
        mvc.perform(get("/api/brand/reviews/new-count").session(brand)).andExpect(jsonPath("$.count").value(0));

        // The buyer edits it: new again for the brand, the reply stays.
        write(olena, product, "{\"rating\":3,\"text\":\"Обміняла на більший\",\"fit\":\"RUNS_SMALL\"}")
            .andExpect(jsonPath("$.brandReply").value("Дякуємо! Беріть на розмір більше"));
        mvc.perform(get("/api/brand/reviews?filter=new").session(brand))
            .andExpect(jsonPath("$.items[0].id").value(id));

        // An empty text removes the reply.
        mvc.perform(put("/api/brand/reviews/" + id + "/reply").session(brand).with(csrf())
                .contentType(MediaType.APPLICATION_JSON).content("{\"text\":\"\"}"))
            .andExpect(status().isNoContent());
        mvc.perform(get("/api/brand/reviews?filter=unanswered").session(brand))
            .andExpect(jsonPath("$.items[0].brandReply").doesNotExist());
    }

    @Test
    void filtersProductAndSeen() throws Exception {
        UUID second = product(brandId, "Сукня");
        String low = reviewId(write(received("А", product), product, review(2, "Так собі")));
        String high = reviewId(write(received("Б", product), product, review(5, "Супер")));
        reviewId(write(received("В", second), second, review(4, "Добре")));

        mvc.perform(get("/api/brand/reviews?filter=low").session(brand))
            .andExpect(jsonPath("$.items.length()").value(1))
            .andExpect(jsonPath("$.items[0].id").value(low));
        mvc.perform(get("/api/brand/reviews?productId=" + second).session(brand))
            .andExpect(jsonPath("$.items.length()").value(1))
            .andExpect(jsonPath("$.stats.count").value(1))
            .andExpect(jsonPath("$.stats.average").value(4.0));
        mvc.perform(get("/api/brand/reviews?filter=other").session(brand)).andExpect(status().isBadRequest());

        mvc.perform(post("/api/brand/reviews/seen").session(brand).with(csrf())
                .contentType(MediaType.APPLICATION_JSON).content("{\"ids\":[\"" + low + "\",\"" + high + "\"]}"))
            .andExpect(status().isNoContent());
        mvc.perform(get("/api/brand/reviews/new-count").session(brand)).andExpect(jsonPath("$.count").value(1));
        mvc.perform(get("/api/brand/reviews?filter=new").session(brand))
            .andExpect(jsonPath("$.items.length()").value(1))
            .andExpect(jsonPath("$.stats.new").value(1));
        // Another brand marking them changes nothing.
        mvc.perform(post("/api/brand/reviews/seen").session(otherBrand()).with(csrf())
                .contentType(MediaType.APPLICATION_JSON).content("{\"ids\":[\"" + low + "\"]}"))
            .andExpect(status().isNoContent());
    }

    @Test
    void aReportHidesTheReviewFromEveryone() throws Exception {
        String id = reviewId(write(received("Олена", product), product, review(1, "Спам спам спам")));
        mvc.perform(post("/api/brand/reviews/" + id + "/report").session(brand).with(csrf()))
            .andExpect(status().isNoContent());
        mvc.perform(get("/api/products/" + product + "/reviews"))
            .andExpect(jsonPath("$.items").isEmpty())
            .andExpect(jsonPath("$.summary.count").value(0));
        mvc.perform(get("/api/brand/reviews").session(brand)).andExpect(jsonPath("$.items").isEmpty());
        mvc.perform(post("/api/brand/reviews/" + id + "/report").session(brand).with(csrf()))
            .andExpect(status().isNotFound());
        assertThat(jdbc.sql("SELECT status FROM product_reviews WHERE id = :id").param("id", UUID.fromString(id))
            .query(String.class).single()).isEqualTo("hidden");
    }

    @Test
    void insightsFromThirtyPercentOfAtLeastThreeReviews() throws Exception {
        // Светр: 2 of 3 say «маломірить» (67 %) → a hint.
        write(received("А", product), product, "{\"rating\":3,\"text\":\"Мало\",\"fit\":\"RUNS_SMALL\"}");
        write(received("Б", product), product, "{\"rating\":3,\"text\":\"Мало\",\"fit\":\"RUNS_SMALL\"}");
        write(received("В", product), product, "{\"rating\":5,\"text\":\"Норм\",\"fit\":\"TRUE_TO_SIZE\"}");
        // Сукня: 1 of 4 says «великомірить» (25 %) → none.
        UUID dress = product(brandId, "Сукня");
        write(received("Г", dress), dress, "{\"rating\":3,\"text\":\"Велика\",\"fit\":\"RUNS_LARGE\"}");
        for (String name : List.of("Д", "Е", "Є")) {
            write(received(name, dress), dress, review(5, "Добре"));
        }
        // Штани: 2 of 2 → too few reviews.
        UUID trousers = product(brandId, "Штани");
        write(received("Ж", trousers), trousers, "{\"rating\":3,\"text\":\"Великі\",\"fit\":\"RUNS_LARGE\"}");
        write(received("З", trousers), trousers, "{\"rating\":3,\"text\":\"Великі\",\"fit\":\"RUNS_LARGE\"}");

        mvc.perform(get("/api/brand/reviews/insights").session(brand))
            .andExpect(jsonPath("$.length()").value(1))
            .andExpect(jsonPath("$[0].productId").value(product.toString()))
            .andExpect(jsonPath("$[0].name").value("Светр оверсайз"))
            .andExpect(jsonPath("$[0].fit").value("RUNS_SMALL"))
            .andExpect(jsonPath("$[0].share").value(0.67));
        mvc.perform(get("/api/brand/reviews/insights").session(otherBrand())).andExpect(jsonPath("$").isEmpty());
        mvc.perform(get("/api/products/" + product + "/reviews"))
            .andExpect(jsonPath("$.summary.fit.RUNS_SMALL").value(2))
            .andExpect(jsonPath("$.summary.fit.TRUE_TO_SIZE").value(1))
            .andExpect(jsonPath("$.summary.fit.RUNS_LARGE").value(0));
    }

    /* ---------- Helpers ---------- */

    private ResultActions write(MockHttpSession session, UUID productId, String body) throws Exception {
        return mvc.perform(put("/api/products/" + productId + "/reviews/mine").session(session).with(csrf())
            .contentType(MediaType.APPLICATION_JSON).content(body));
    }

    private static String review(int rating, String text) {
        return "{\"rating\":" + rating + ",\"text\":\"" + text + "\"}";
    }

    private static String reviewId(ResultActions result) throws Exception {
        return JsonPath.read(result.andExpect(status().isOk()).andReturn().getResponse().getContentAsString(), "$.id");
    }

    private UUID product(UUID brand, String name) {
        return jdbc.sql("""
                INSERT INTO products (brand_id, name, price_uah, photo_url, product_url, status, published_at, sizes)
                VALUES (:brand, :name, 1200, 'https://cdn.example.com/p.jpg', 'https://shop.example.com/p',
                        'published', now(), CAST('[{"label":"S","available":true},{"label":"M","available":true}]' AS jsonb))
                RETURNING id
                """).param("brand", brand).param("name", name).query(UUID.class).single();
    }

    private MockHttpSession buyer(String name) throws Exception {
        String email = "rev-" + UUID.randomUUID() + "@example.com";
        return (MockHttpSession) mvc.perform(post("/api/buyer/register").with(csrf())
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"name\":\"" + name + "\",\"login\":\"" + email + "\",\"password\":\"secret-123\"}"))
            .andExpect(status().isCreated())
            .andReturn().getRequest().getSession(false);
    }

    /** A buyer who ordered each product and received it (the brand order delivered). */
    private MockHttpSession received(String name, UUID... products) throws Exception {
        MockHttpSession session = buyer(name);
        UUID id = buyerId(session);
        for (UUID productId : products) {
            order(id, productId, "delivered");
        }
        return session;
    }

    private UUID buyerId(MockHttpSession buyer) throws Exception {
        String me = mvc.perform(get("/api/buyer/me").session(buyer)).andReturn().getResponse().getContentAsString();
        return UUID.fromString(JsonPath.read(me, "$.id"));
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

    private void order(UUID buyerId, UUID productId, String brandStatus) {
        String number = "FUL-2026-" + ThreadLocalRandom.current().nextInt(100_000_000, 999_999_999);
        UUID orderId = jdbc.sql("""
                INSERT INTO orders (number, buyer_id, first_name, last_name, phone, email, delivery_method,
                                    city_ref, city_name, warehouse_ref, warehouse_name, payment_method,
                                    payment_status, total_uah)
                VALUES (:n, :b, 'Олена', 'Тест', '+380501234567', 'buyer@example.com', 'np_warehouse',
                        'c', 'Київ', 'w', 'Відділення 1', 'card', 'paid', 1200)
                RETURNING id
                """).param("n", number).param("b", buyerId).query(UUID.class).single();
        UUID brandOrder = jdbc.sql("""
                INSERT INTO brand_orders (order_id, brand_id, status, subtotal_uah, cancel_reason, cancelled_at,
                                          ttn, payment_status, amount_uah)
                VALUES (:o, :brand, :s, 1200, CASE WHEN :s = 'cancelled' THEN 'test' END,
                        CASE WHEN :s = 'cancelled' THEN now() END,
                        CASE WHEN :s IN ('shipped', 'delivered') THEN '20450000000000' END, 'paid', 1200)
                RETURNING id
                """).param("o", orderId).param("brand", brandId).param("s", brandStatus).query(UUID.class).single();
        jdbc.sql("INSERT INTO product_variants (product_id, size_label) VALUES (:p, 'M') ON CONFLICT DO NOTHING")
            .param("p", productId).update();
        UUID variant = jdbc.sql("SELECT id FROM product_variants WHERE product_id = :p AND size_label = 'M'")
            .param("p", productId).query(UUID.class).single();
        jdbc.sql("""
                INSERT INTO order_items (brand_order_id, product_id, variant_id, product_name, size_label,
                                         unit_price_uah, quantity)
                VALUES (:bo, :p, :v, 'x', 'M', 1200, 1)
                """).param("bo", brandOrder).param("p", productId).param("v", variant).update();
    }
}
