package ua.fulla.rewards;

import static io.zonky.test.db.AutoConfigureEmbeddedDatabase.DatabaseProvider.ZONKY;
import static io.zonky.test.db.AutoConfigureEmbeddedDatabase.RefreshMode.AFTER_EACH_TEST_METHOD;
import static org.assertj.core.api.Assertions.assertThat;
import static org.hamcrest.Matchers.contains;
import static org.hamcrest.Matchers.hasSize;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.csrf;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;
import static ua.fulla.CheckoutTestSupport.asBrand;
import static ua.fulla.CheckoutTestSupport.asBuyer;
import static ua.fulla.CheckoutTestSupport.brand;
import static ua.fulla.CheckoutTestSupport.buyer;
import static ua.fulla.ReturnsTestSupport.admin;
import static ua.fulla.ReturnsTestSupport.asAdmin;
import static ua.fulla.rewards.RewardsTestSupport.completed;
import static ua.fulla.rewards.RewardsTestSupport.item;
import static ua.fulla.rewards.RewardsTestSupport.order;

import io.zonky.test.db.AutoConfigureEmbeddedDatabase;
import java.time.Duration;
import java.time.Instant;
import java.util.UUID;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.http.MediaType;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.test.web.servlet.MockMvc;
import ua.fulla.rewards.RewardsTestSupport.Item;

/**
 * The rewards API (ADR-0037): the JSON field names, who may call what, and the administrator's
 * removals (validation, 404, 409, and a removal that survives the daily recount).
 */
@SpringBootTest(properties = "fulla.rewards.jobs-enabled=false")
@AutoConfigureMockMvc
@AutoConfigureEmbeddedDatabase(provider = ZONKY, refresh = AFTER_EACH_TEST_METHOD)
class RewardsApiTest {

    @Autowired
    MockMvc mvc;

    @Autowired
    JdbcClient jdbc;

    @Autowired
    RewardService service;

    UUID lileyaId;
    UUID adminId;

    /** Lileya ships 10 of 10 orders in time (FAST_SHIPPING) and is «Бренд тижня» now. */
    @BeforeEach
    void setUp() {
        Instant now = Instant.now();
        lileyaId = brand(jdbc, "Lileya");
        adminId = admin(jdbc);
        Item lileya = item(jdbc, lileyaId);
        for (int i = 0; i < 10; i++) {
            order(jdbc, buyer(jdbc), lileya, "delivered", "card", 1, now.minus(Duration.ofDays(10)),
                Duration.ofDays(1));
        }
        service.recalculate(now);
        Instant weekStart = RewardRules.weekStart(now);
        jdbc.sql("""
                INSERT INTO brand_of_week (brand_id, starts_at, ends_at, completed_orders, items, amount_uah, reviews)
                VALUES (:brand, :starts, :ends, 7, 9, 9000, 2)
                """)
            .param("brand", lileyaId).param("starts", RewardsTestSupport.ts(weekStart))
            .param("ends", RewardsTestSupport.ts(now.plus(Duration.ofDays(1))))
            .update();
    }

    @Test
    void thePublicListHasTheDocumentedFields() throws Exception {
        mvc.perform(get("/api/rewards"))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.brandOfWeek.brandName").value("Lileya"))
            .andExpect(jsonPath("$.brandOfWeek.startsAt").isString())
            .andExpect(jsonPath("$.brandOfWeek.endsAt").isString())
            .andExpect(jsonPath("$.brands", hasSize(1)))
            .andExpect(jsonPath("$.brands[0].brandName").value("Lileya"))
            .andExpect(jsonPath("$.brands[0].tier").value("NEW"))
            .andExpect(jsonPath("$.brands[0].badges", contains("FAST_SHIPPING")))
            .andExpect(jsonPath("$.brands[0].feedBoost").value(1.0))
            .andExpect(jsonPath("$.brands[0].newBrand").value(false));
    }

    @Test
    void theCabinetIsTheBrandsOnly() throws Exception {
        mvc.perform(get("/api/cabinet/rewards")).andExpect(status().isUnauthorized());
        mvc.perform(get("/api/cabinet/rewards").with(asBuyer(buyer(jdbc)))).andExpect(status().isForbidden());
        mvc.perform(get("/api/cabinet/rewards").with(asBrand(lileyaId)))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.tier").value("NEW"))
            .andExpect(jsonPath("$.feedBoost").value(1.0))
            .andExpect(jsonPath("$.nextTier.tier").value("SILVER"))
            .andExpect(jsonPath("$.nextTier.ordersMissing").value(10))
            .andExpect(jsonPath("$.badges", hasSize(4)))
            .andExpect(jsonPath("$.badges[1].badge").value("FAST_SHIPPING"))
            .andExpect(jsonPath("$.badges[1].earned").value(true))
            .andExpect(jsonPath("$.badges[1].missing").value(0))
            .andExpect(jsonPath("$.badges[1].sample").value(10))
            .andExpect(jsonPath("$.badges[1].minSample").value(10))
            .andExpect(jsonPath("$.badges[1].target").value(0.9))
            .andExpect(jsonPath("$.brandOfWeek.current").value(true))
            .andExpect(jsonPath("$.brandOfWeek.eligible").value(false))
            .andExpect(jsonPath("$.brandOfWeek.minItems").value(5))
            // The brand's weeks as «Бренд тижня», newest first.
            .andExpect(jsonPath("$.history", hasSize(1)))
            .andExpect(jsonPath("$.history[0].startsAt").isString())
            .andExpect(jsonPath("$.history[0].endsAt").isString())
            .andExpect(jsonPath("$.history[0].revoked").value(false));
    }

    @Test
    void theAdminListIsTheAdministratorsOnly() throws Exception {
        mvc.perform(get("/api/admin/rewards").with(asBrand(lileyaId))).andExpect(status().isForbidden());
        mvc.perform(get("/api/admin/rewards").with(asAdmin(adminId)))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.brandOfWeek.brandName").value("Lileya"))
            .andExpect(jsonPath("$.brandOfWeek.completedOrders").value(7))
            .andExpect(jsonPath("$.brands[0].brandId").value(lileyaId.toString()))
            .andExpect(jsonPath("$.brands[0].badges", contains("FAST_SHIPPING")))
            .andExpect(jsonPath("$.brands[0].numbers.shippedFast").value(10))
            .andExpect(jsonPath("$.brands[0].numbers.shippingSample").value(10))
            .andExpect(jsonPath("$.brands[0].revocations", hasSize(0)));
    }

    @Test
    void aRemovalNeedsARewardAndAReason() throws Exception {
        revoke(lileyaId, "{\"reward\":\"FAST_SHIPPING\",\"reason\":\"  \"}")
            .andExpect(status().isBadRequest())
            .andExpect(jsonPath("$.error.code").value("VALIDATION_FAILED"))
            .andExpect(jsonPath("$.error.fields.reason").value("VALIDATION_FAILED"));
        revoke(lileyaId, "{\"reward\":\"GOLDEN_STAR\",\"reason\":\"x\"}")
            .andExpect(status().isBadRequest())
            .andExpect(jsonPath("$.error.fields.reward").value("VALIDATION_FAILED"));
        revoke(lileyaId, "{\"reward\":\"FAST_SHIPPING\",\"reason\":\"" + "я".repeat(501) + "\"}")
            .andExpect(status().isBadRequest());
        revoke(UUID.randomUUID(), "{\"reward\":\"FAST_SHIPPING\",\"reason\":\"Накрутка\"}")
            .andExpect(status().isNotFound())
            .andExpect(jsonPath("$.error.code").value("NOT_FOUND"));
        revoke(lileyaId, "{\"reward\":\"FEW_RETURNS\",\"reason\":\"Накрутка\"}")
            .andExpect(status().isConflict())
            .andExpect(jsonPath("$.error.code").value("INVALID_STATE"));
        revoke(lileyaId, "{\"reward\":\"TIER\",\"reason\":\"Накрутка\"}")
            .andExpect(status().isConflict());
        mvc.perform(post("/api/admin/rewards/" + lileyaId + "/revoke").with(asBrand(lileyaId)).with(csrf())
                .contentType(MediaType.APPLICATION_JSON).content("{\"reward\":\"FAST_SHIPPING\",\"reason\":\"x\"}"))
            .andExpect(status().isForbidden());
        assertThat(jdbc.sql("SELECT count(*) FROM brand_reward_revocations").query(Integer.class).single()).isZero();
    }

    @Test
    void aRemovedBadgeStaysRemovedThroughTheDailyRecount() throws Exception {
        revoke(lileyaId, "{\"reward\":\"FAST_SHIPPING\",\"reason\":\"Фіктивні ТТН\"}")
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.brands[0].badges", hasSize(0)))
            .andExpect(jsonPath("$.brands[0].revocations[0].reward").value("FAST_SHIPPING"))
            .andExpect(jsonPath("$.brands[0].revocations[0].reason").value("Фіктивні ТТН"))
            .andExpect(jsonPath("$.brands[0].revocations[0].until").isString());

        service.recalculate(Instant.now());
        mvc.perform(get("/api/rewards")).andExpect(jsonPath("$.brands", hasSize(0)));
        mvc.perform(get("/api/cabinet/rewards").with(asBrand(lileyaId)))
            .andExpect(jsonPath("$.badges[1].earned").value(false))
            .andExpect(jsonPath("$.badges[1].revoked").value(true));

        // The removal lasts 30 days.
        Instant until = jdbc.sql("SELECT until FROM brand_reward_revocations").query(java.sql.Timestamp.class)
            .single().toInstant();
        assertThat(until).isBetween(Instant.now().plus(Duration.ofDays(29)), Instant.now().plus(Duration.ofDays(31)));
    }

    @Test
    void aRemovedBrandOfWeekLeavesTheCarouselAndCantWinForThirtyDays() throws Exception {
        revoke(lileyaId, "{\"reward\":\"BRAND_OF_WEEK\",\"reason\":\"Замовлення від себе\"}")
            .andExpect(status().isOk());
        mvc.perform(get("/api/rewards")).andExpect(jsonPath("$.brandOfWeek").doesNotExist());
        assertThat(jdbc.sql("SELECT revoke_reason FROM brand_of_week").query(String.class).single())
            .isEqualTo("Замовлення від себе");
        // A second removal: nothing to remove.
        revoke(lileyaId, "{\"reward\":\"BRAND_OF_WEEK\",\"reason\":\"Ще раз\"}").andExpect(status().isConflict());

        // Next Monday: Lileya just was «Бренд тижня» (no two weeks in a row); Bevza wins.
        Instant nextMonday = RewardRules.weekStart(Instant.now()).plus(Duration.ofDays(7));
        Item lileya = item(jdbc, lileyaId);
        Item bevza = item(jdbc, brand(jdbc, "Bevza"));
        Item gunia = item(jdbc, brand(jdbc, "Gunia"));
        completed(jdbc, buyer(jdbc), bevza, 5, nextMonday.minus(Duration.ofDays(3)));
        assertThat(service.chooseBrandOfWeek(nextMonday)).map(w -> w.brandId()).contains(bevza.brandId());

        // The Monday after: Lileya has the most orders, but the removal bars it for 30 days.
        Instant thirdMonday = nextMonday.plus(Duration.ofDays(7));
        for (int i = 0; i < 3; i++) {
            completed(jdbc, buyer(jdbc), lileya, 5, thirdMonday.minus(Duration.ofDays(3)));
        }
        completed(jdbc, buyer(jdbc), gunia, 5, thirdMonday.minus(Duration.ofDays(3)));
        assertThat(service.chooseBrandOfWeek(thirdMonday)).map(w -> w.brandId()).contains(gunia.brandId());
    }

    private org.springframework.test.web.servlet.ResultActions revoke(UUID brandId, String json) throws Exception {
        return mvc.perform(post("/api/admin/rewards/" + brandId + "/revoke").with(asAdmin(adminId)).with(csrf())
            .contentType(MediaType.APPLICATION_JSON).content(json));
    }
}
