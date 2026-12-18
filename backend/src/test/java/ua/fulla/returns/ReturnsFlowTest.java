package ua.fulla.returns;

import static io.zonky.test.db.AutoConfigureEmbeddedDatabase.DatabaseProvider.ZONKY;
import static org.assertj.core.api.Assertions.assertThat;
import static org.hamcrest.Matchers.hasSize;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.csrf;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.multipart;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.content;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;
import static ua.fulla.CheckoutTestSupport.asBrand;
import static ua.fulla.CheckoutTestSupport.asBuyer;
import static ua.fulla.CheckoutTestSupport.brand;
import static ua.fulla.CheckoutTestSupport.buyer;
import static ua.fulla.CheckoutTestSupport.publishedProduct;
import static ua.fulla.CheckoutTestSupport.stock;
import static ua.fulla.CheckoutTestSupport.variant;
import static ua.fulla.ReturnsTestSupport.PNG;
import static ua.fulla.ReturnsTestSupport.admin;
import static ua.fulla.ReturnsTestSupport.age;
import static ua.fulla.ReturnsTestSupport.asAdmin;
import static ua.fulla.ReturnsTestSupport.delivered;
import static ua.fulla.ReturnsTestSupport.order;

import com.jayway.jsonpath.JsonPath;
import io.zonky.test.db.AutoConfigureEmbeddedDatabase;
import java.nio.charset.StandardCharsets;
import java.util.UUID;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.http.MediaType;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.mock.web.MockMultipartFile;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.ResultActions;
import ua.fulla.ReturnsTestSupport;
import ua.fulla.ReturnsTestSupport.Bought;
import ua.fulla.ReturnsTestSupport.Delivered;

/**
 * Returns and exchanges (ADR-0034) with the fake payment provider: the rules of a new request,
 * who pays the shipping, every state of the flow with its history, the exchange stock, the
 * disputes, the deadlines and the rate limit. Access of other accounts: ReturnsAccessTest.
 */
@SpringBootTest(properties = {
    "fulla.checkout.enabled=true",
    "fulla.payments.provider=fake",
    "fulla.returns.max-requests-per-minute=5",
})
@AutoConfigureMockMvc
@AutoConfigureEmbeddedDatabase(provider = ZONKY)
@org.junit.jupiter.api.extension.ExtendWith(org.springframework.boot.test.system.OutputCaptureExtension.class)
class ReturnsFlowTest {

    @Autowired
    MockMvc mvc;

    @Autowired
    JdbcClient jdbc;

    @Autowired
    ReturnService service;

    UUID brand;
    UUID buyer;
    UUID adminId;
    UUID dress;
    UUID dressS;
    UUID dressM;
    UUID dressL;
    UUID coatM;

    @BeforeEach
    void catalogue() {
        brand = brand(jdbc, "Lileya");
        buyer = buyer(jdbc);
        adminId = admin(jdbc);
        dress = publishedProduct(jdbc, brand, "Сукня", 2400, null);
        dressS = variant(jdbc, dress, "S", 5);
        dressM = variant(jdbc, dress, "M", 2);
        dressL = variant(jdbc, dress, "L", 0);
        coatM = variant(jdbc, publishedProduct(jdbc, brand, "Пальто", 7000, null), "M", 3);
    }

    private Delivered deliveredDress(int quantity) {
        // Paid with the fake provider of these tests: its refunds always succeed.
        return order(jdbc, buyer, brand, "card", "delivered", 2, null, "fake",
            new Bought(dress, dressS, "Сукня", "S", 2400, quantity));
    }

    // ---------- the orders a request can be made for, the brand's address ----------

    @Test
    void eligibleOrdersAreDeliveredWithin14DaysWithAnItemLeft() throws Exception {
        Delivered fresh = deliveredDress(1);
        order(jdbc, buyer, brand, "card", "delivered", 20, null, "fake",
            new Bought(dress, dressS, "Сукня", "S", 2400, 1));
        order(jdbc, buyer, brand, "card", "shipped", 1, null, "fake",
            new Bought(dress, dressS, "Сукня", "S", 2400, 1));
        mvc.perform(get("/api/returns/eligible").with(asBuyer(buyer)))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$", hasSize(1)))
            .andExpect(jsonPath("$[0].brandOrderId").value(fresh.brandOrderId().toString()))
            .andExpect(jsonPath("$[0].orderNumber").value(fresh.number()))
            .andExpect(jsonPath("$[0].brandName").value("Lileya"))
            .andExpect(jsonPath("$[0].returnableQuantity").value(1))
            .andExpect(jsonPath("$[0].deliveredAt").exists())
            .andExpect(jsonPath("$[0].deadline").exists());
        // Its only item is in a request now: nothing left to return.
        create(returnJson(fresh, "WRONG_SIZE", 1)).andExpect(status().isCreated());
        mvc.perform(get("/api/returns/eligible").with(asBuyer(buyer))).andExpect(jsonPath("$", hasSize(0)));
    }

    @Test
    void theBuyerSeesTheBrandsAddressOnceApproved() throws Exception {
        mvc.perform(put("/api/cabinet/returns/settings").with(asBrand(brand)).with(csrf())
                .contentType(MediaType.APPLICATION_JSON).content("""
                    {"returnShippingPayer":"BUYER","returnAddress":{"recipient":"ФОП Ліля Коваль",
                     "phone":"067 123 45 67","city":"Київ","warehouse":"Відділення №12: вул. Хрещатик, 1"}}
                    """))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.returnAddress.phone").value("+380671234567"))
            .andExpect(jsonPath("$.returnAddress.city").value("Київ"));
        UUID id = create(returnJson(deliveredDress(1), "WRONG_SIZE", 1)).andExpect(status().isCreated())
            .andExpect(jsonPath("$.returnAddress").doesNotExist()).andReturn().id();
        brandAction(id, "approve").andExpect(status().isOk());
        mvc.perform(get("/api/returns/" + id).with(asBuyer(buyer)))
            .andExpect(jsonPath("$.returnAddress.recipient").value("ФОП Ліля Коваль"))
            .andExpect(jsonPath("$.returnAddress.warehouse").value("Відділення №12: вул. Хрещатик, 1"));
    }

    @Test
    void theAddressHasAllItsFieldsOrNone() throws Exception {
        mvc.perform(put("/api/cabinet/returns/settings").with(asBrand(brand)).with(csrf())
                .contentType(MediaType.APPLICATION_JSON).content("""
                    {"returnShippingPayer":"BUYER","returnAddress":{"recipient":" ","phone":"123",
                     "city":"Київ","warehouse":"Відділення №1"}}
                    """))
            .andExpect(status().isBadRequest())
            .andExpect(jsonPath("$.error.code").value("RETURN_INVALID"))
            .andExpect(jsonPath("$.error.fields['returnAddress.recipient']").value("RETURN_INVALID"))
            .andExpect(jsonPath("$.error.fields['returnAddress.phone']").value("RETURN_INVALID"));
        // Without it: no address (and the payer still saved).
        mvc.perform(put("/api/cabinet/returns/settings").with(asBrand(brand)).with(csrf())
                .contentType(MediaType.APPLICATION_JSON).content("{\"returnShippingPayer\":\"BRAND\"}"))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.returnAddress").doesNotExist());
    }

    // ---------- the letters (DEMO MAIL in the log, like the orders') and the list cards ----------

    @Test
    void theBrandGetsALetterAboutANewRequestAndTheBuyerAboutEachStatus(
            org.springframework.boot.test.system.CapturedOutput output) throws Exception {
        Delivered order = deliveredDress(1);
        String brandEmail = jdbc.sql("SELECT email FROM brand_accounts WHERE id = :id").param("id", brand)
            .query(String.class).single();
        String buyerEmail = jdbc.sql("SELECT email FROM orders WHERE number = :n").param("n", order.number())
            .query(String.class).single();
        UUID id = create(returnJson(order, "WRONG_SIZE", 1)).andExpect(status().isCreated()).andReturn().id();
        assertThat(output.getOut()).contains("[DEMO MAIL] To: " + brandEmail)
            .contains("нова заявка на повернення до замовлення " + order.number());
        mvc.perform(post("/api/cabinet/returns/" + id + "/reject").with(asBrand(brand)).with(csrf())
                .contentType(MediaType.APPLICATION_JSON).content("{\"reason\":\"Сліди носіння\"}"))
            .andExpect(status().isOk());
        assertThat(output.getOut()).contains("[DEMO MAIL] To: " + buyerEmail)
            .contains("— бренд відмовив").contains("Сліди носіння");
        // A refused step writes nothing: no letter about a state that did not happen.
        int letters = output.getOut().split("\\[DEMO MAIL\\]", -1).length;
        brandAction(id, "approve").andExpect(status().isConflict());
        assertThat(output.getOut().split("\\[DEMO MAIL\\]", -1).length).isEqualTo(letters);
    }

    @Test
    void listCardsCarryTheItemsAndThePaymentMethod() throws Exception {
        Delivered order = deliveredDress(1);
        create(exchangeJson(order, dressM)).andExpect(status().isCreated());
        mvc.perform(get("/api/cabinet/returns").with(asBrand(brand)))
            .andExpect(jsonPath("$[0].paymentMethod").value("CARD"))
            .andExpect(jsonPath("$[0].items[0].productName").value("Сукня"))
            .andExpect(jsonPath("$[0].items[0].size").value("S"))
            .andExpect(jsonPath("$[0].items[0].exchangeSize").value("M"))
            .andExpect(jsonPath("$[0].items[0].quantity").value(1));
    }

    // ---------- the new request ----------

    @Test
    void theBuyerSeesWhoPaysTheShippingBeforeSending() throws Exception {
        Delivered order = deliveredDress(1);
        mvc.perform(get("/api/returns/options").param("brandOrderId", order.brandOrderId().toString())
                .with(asBuyer(buyer)))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.open").value(true))
            .andExpect(jsonPath("$.orderNumber").value(order.number()))
            .andExpect(jsonPath("$.brandName").value("Lileya"))
            .andExpect(jsonPath("$.paymentMethod").value("CARD"))
            .andExpect(jsonPath("$.returnShippingPayer").value("BRAND_IF_DEFECT"))
            .andExpect(jsonPath("$.shippingPayerByReason.DEFECT").value("BRAND"))
            .andExpect(jsonPath("$.shippingPayerByReason.WRONG_ITEM").value("BRAND"))
            .andExpect(jsonPath("$.shippingPayerByReason.WRONG_SIZE").value("BUYER"))
            .andExpect(jsonPath("$.photoRequiredFor", hasSize(2)))
            .andExpect(jsonPath("$.items[0].orderItemId").value(order.itemIds().get(0).toString()))
            .andExpect(jsonPath("$.items[0].returnableQuantity").value(1))
            // Another size in stock: M; L is sold out, S is the one bought.
            .andExpect(jsonPath("$.items[0].exchangeOptions", hasSize(1)))
            .andExpect(jsonPath("$.items[0].exchangeOptions[0].variantId").value(dressM.toString()))
            .andExpect(jsonPath("$.deadline").exists());

        mvc.perform(put("/api/cabinet/returns/settings").with(asBrand(brand)).with(csrf())
                .contentType(MediaType.APPLICATION_JSON).content("{\"returnShippingPayer\":\"BRAND\"}"))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.returnShippingPayer").value("BRAND"))
            .andExpect(jsonPath("$.shippingPayerByReason.DISLIKED").value("BRAND"));
        mvc.perform(get("/api/returns/options").param("brandOrderId", order.brandOrderId().toString())
                .with(asBuyer(buyer)))
            .andExpect(jsonPath("$.shippingPayerByReason.DISLIKED").value("BRAND"));
    }

    @Test
    void theShippingPayerIsFrozenWhenTheRequestIsMade() throws Exception {
        saveSetting("BUYER");
        Delivered order = deliveredDress(1);
        UUID id = create(returnJson(order, "WRONG_SIZE", 1)).andExpect(status().isCreated())
            .andExpect(jsonPath("$.shippingPayer").value("BUYER")).andReturn().id();
        saveSetting("BRAND");
        mvc.perform(get("/api/returns/" + id).with(asBuyer(buyer)))
            .andExpect(jsonPath("$.shippingPayer").value("BUYER"));
    }

    @Test
    void aNewReturnHasTheContractFields() throws Exception {
        Delivered order = deliveredDress(1);
        create(returnJsonWithComment(order, "WRONG_SIZE", 1, "Замала в плечах"))
            .andExpect(status().isCreated())
            .andExpect(jsonPath("$.id").exists())
            .andExpect(jsonPath("$.status").value("REQUESTED"))
            .andExpect(jsonPath("$.type").value("RETURN"))
            .andExpect(jsonPath("$.reason").value("WRONG_SIZE"))
            .andExpect(jsonPath("$.comment").value("Замала в плечах"))
            .andExpect(jsonPath("$.shippingPayer").value("BUYER"))
            .andExpect(jsonPath("$.paymentMethod").value("CARD"))
            .andExpect(jsonPath("$.refundAmountUah").value(2400))
            .andExpect(jsonPath("$.orderNumber").value(order.number()))
            .andExpect(jsonPath("$.brandOrderId").value(order.brandOrderId().toString()))
            .andExpect(jsonPath("$.brandName").value("Lileya"))
            .andExpect(jsonPath("$.items[0].productName").value("Сукня"))
            .andExpect(jsonPath("$.items[0].quantity").value(1))
            .andExpect(jsonPath("$.items[0].unitPriceUah").value(2400))
            .andExpect(jsonPath("$.photos", hasSize(0)))
            .andExpect(jsonPath("$.history", hasSize(1)))
            .andExpect(jsonPath("$.history[0].to").value("REQUESTED"))
            .andExpect(jsonPath("$.history[0].actor").value("BUYER"))
            .andExpect(jsonPath("$.history[0].at").exists())
            .andExpect(jsonPath("$.refunds", hasSize(0)));
        mvc.perform(get("/api/returns").with(asBuyer(buyer)))
            .andExpect(jsonPath("$", hasSize(1)))
            .andExpect(jsonPath("$[0].status").value("REQUESTED"))
            .andExpect(jsonPath("$[0].itemsCount").value(1));
    }

    @Test
    void theRefundIsWhatTheBuyerPaidForTheItemsNotTheListPrice() throws Exception {
        // 2 × 2400 = 4800, paid 4320 after a −10 % code: one returned dress gives back 2160.
        Delivered order = order(jdbc, buyer, brand, "card", "delivered", 1, 4320, "fake",
            new Bought(dress, dressS, "Сукня", "S", 2400, 2));
        create(returnJson(order, "DISLIKED", 1)).andExpect(status().isCreated())
            .andExpect(jsonPath("$.refundAmountUah").value(2160));
    }

    @Test
    void onlyWithin14DaysOfDelivery() throws Exception {
        Delivered old = delivered(jdbc, buyer, brand, "card", 15, new Bought(dress, dressS, "Сукня", "S", 2400, 1));
        create(returnJson(old, "DISLIKED", 1)).andExpect(status().isConflict())
            .andExpect(jsonPath("$.error.code").value("RETURN_WINDOW_CLOSED"));
        mvc.perform(get("/api/returns/options").param("brandOrderId", old.brandOrderId().toString())
                .with(asBuyer(buyer)))
            .andExpect(jsonPath("$.open").value(false));

        Delivered onTheWay = order(jdbc, buyer, brand, "card", "shipped", 0, null, "fake",
            new Bought(dress, dressS, "Сукня", "S", 2400, 1));
        create(returnJson(onTheWay, "DISLIKED", 1)).andExpect(status().isConflict())
            .andExpect(jsonPath("$.error.code").value("RETURN_WINDOW_CLOSED"));
        assertThat(count("return_requests")).isZero();
    }

    @Test
    void theFieldsAreChecked() throws Exception {
        Delivered order = deliveredDress(1);
        String item = order.itemIds().get(0).toString();
        create("{\"brandOrderId\":\"" + order.brandOrderId() + "\",\"type\":\"GIFT\",\"reason\":\"DISLIKED\","
                + "\"items\":[{\"orderItemId\":\"" + item + "\",\"quantity\":1}]}")
            .andExpect(status().isBadRequest())
            .andExpect(jsonPath("$.error.code").value("RETURN_INVALID"))
            .andExpect(jsonPath("$.error.fields.type").value("RETURN_INVALID"));
        create(returnJsonWithComment(order, "DISLIKED", 1, "x".repeat(501)))
            .andExpect(status().isBadRequest())
            .andExpect(jsonPath("$.error.fields.comment").value("RETURN_INVALID"));
        create(returnJson(order, "DISLIKED", 0))
            .andExpect(status().isBadRequest())
            .andExpect(jsonPath("$.error.fields.items").value("RETURN_INVALID"));
        // A line of another order of the same buyer.
        Delivered other = deliveredDress(1);
        create("{\"brandOrderId\":\"" + order.brandOrderId() + "\",\"type\":\"RETURN\",\"reason\":\"DISLIKED\","
                + "\"items\":[{\"orderItemId\":\"" + other.itemIds().get(0) + "\",\"quantity\":1}]}")
            .andExpect(status().isBadRequest())
            .andExpect(jsonPath("$.error.fields.items").value("RETURN_INVALID"));
        assertThat(count("return_requests")).isZero();
    }

    @Test
    void aDefectOrAWrongItemNeedsAPhoto() throws Exception {
        Delivered order = deliveredDress(1);
        create(returnJson(order, "DEFECT", 1)).andExpect(status().isBadRequest())
            .andExpect(jsonPath("$.error.code").value("RETURN_PHOTO_REQUIRED"))
            .andExpect(jsonPath("$.error.fields.photos").value("RETURN_PHOTO_REQUIRED"));
        create(returnJson(order, "WRONG_ITEM", 1)).andExpect(status().isBadRequest())
            .andExpect(jsonPath("$.error.code").value("RETURN_PHOTO_REQUIRED"));
    }

    @Test
    void photosAreCheckedByTheirBytesAndArePrivate() throws Exception {
        Delivered order = deliveredDress(1);
        int privateImages = privateImages();
        // Not an image, whatever its name and Content-Type say: nothing is stored.
        createWithPhotos(returnJson(order, "DEFECT", 1),
            new MockMultipartFile("photos", "defect.png", "image/png", "<svg/>".getBytes(StandardCharsets.UTF_8)))
            .andExpect(status().isBadRequest())
            .andExpect(jsonPath("$.error.code").value("IMAGE_INVALID"));
        assertThat(count("return_requests")).isZero();
        assertThat(privateImages()).isEqualTo(privateImages);

        // Four photos: at most 3.
        createWithPhotos(returnJson(order, "DEFECT", 1), png(), png(), png(), png())
            .andExpect(status().isBadRequest())
            .andExpect(jsonPath("$.error.fields.photos").value("RETURN_INVALID"));

        String body = createWithPhotos(returnJson(order, "DEFECT", 1), png(), png())
            .andExpect(status().isCreated())
            .andExpect(jsonPath("$.photos", hasSize(2)))
            .andExpect(jsonPath("$.shippingPayer").value("BRAND"))
            .andReturn().getResponse().getContentAsString();
        String id = JsonPath.read(body, "$.id");
        String photoUrl = JsonPath.read(body, "$.photos[0]");
        String imageId = photoUrl.substring(photoUrl.lastIndexOf('/') + 1);
        assertThat(photoUrl).isEqualTo("/api/returns/" + id + "/photos/" + imageId);

        mvc.perform(get(photoUrl).with(asBuyer(buyer))).andExpect(status().isOk())
            .andExpect(content().contentType("image/png"))
            .andExpect(content().bytes(PNG));
        mvc.perform(get("/api/cabinet/returns/" + id + "/photos/" + imageId).with(asBrand(brand)))
            .andExpect(status().isOk());
        mvc.perform(get("/api/admin/returns/" + id + "/photos/" + imageId).with(asAdmin(adminId)))
            .andExpect(status().isOk());
        // Never through the public image endpoint.
        mvc.perform(get("/api/images/" + imageId)).andExpect(status().isNotFound());
    }

    @Test
    void anItemCantBeInTwoRequests() throws Exception {
        Delivered order = deliveredDress(1);
        UUID first = create(returnJson(order, "DISLIKED", 1)).andExpect(status().isCreated()).andReturn().id();
        create(returnJson(order, "DISLIKED", 1)).andExpect(status().isConflict())
            .andExpect(jsonPath("$.error.code").value("RETURN_QUANTITY_EXCEEDED"));
        // A cancelled request frees the item again.
        mvc.perform(post("/api/returns/" + first + "/cancel").with(asBuyer(buyer)).with(csrf()))
            .andExpect(status().isOk()).andExpect(jsonPath("$.status").value("CANCELLED"));
        create(returnJson(order, "DISLIKED", 1)).andExpect(status().isCreated());
    }

    // ---------- the return ----------

    @Test
    void aReturnGoesThroughEveryStateAndTheMoneyComesBack() throws Exception {
        Delivered order = deliveredDress(1);
        UUID id = create(returnJson(order, "WRONG_SIZE", 1)).andExpect(status().isCreated()).andReturn().id();

        brandAction(id, "approve").andExpect(status().isOk()).andExpect(jsonPath("$.status").value("APPROVED"));
        mvc.perform(post("/api/returns/" + id + "/ship-back").with(asBuyer(buyer)).with(csrf())
                .contentType(MediaType.APPLICATION_JSON).content("{\"ttn\":\"2045 12\"}"))
            .andExpect(status().isBadRequest()).andExpect(jsonPath("$.error.code").value("TTN_INVALID"));
        mvc.perform(post("/api/returns/" + id + "/ship-back").with(asBuyer(buyer)).with(csrf())
                .contentType(MediaType.APPLICATION_JSON).content("{\"ttn\":\"2045 0000 1234 56\"}"))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.status").value("SHIPPED_BACK"))
            .andExpect(jsonPath("$.backTtn").value("20450000123456"));

        brandAction(id, "receive").andExpect(status().isOk())
            .andExpect(jsonPath("$.status").value("REFUNDED"))
            .andExpect(jsonPath("$.refunds", hasSize(1)))
            .andExpect(jsonPath("$.refunds[0].result").value("SUCCESS"))
            .andExpect(jsonPath("$.refunds[0].amountUah").value(2400));
        assertThat(jdbc.sql("SELECT refunded_uah FROM payments WHERE id = :id").param("id", order.paymentId())
            .query(Integer.class).single()).isEqualTo(2400);
        // The brand order stays delivered and paid: only its returned part came back.
        assertThat(jdbc.sql("SELECT status || '/' || payment_status FROM brand_orders WHERE id = :id")
            .param("id", order.brandOrderId()).query(String.class).single()).isEqualTo("delivered/paid");

        mvc.perform(post("/api/returns/" + id + "/close").with(asBuyer(buyer)).with(csrf()))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.status").value("CLOSED"))
            .andExpect(jsonPath("$.history[*].to").value(org.hamcrest.Matchers.contains(
                "REQUESTED", "APPROVED", "SHIPPED_BACK", "RECEIVED", "REFUNDED", "CLOSED")))
            .andExpect(jsonPath("$.history[*].actor").value(org.hamcrest.Matchers.contains(
                "BUYER", "BRAND", "BUYER", "BRAND", "BRAND", "BUYER")))
            // The buyer never sees LiqPay's raw answer; the brand does.
            .andExpect(jsonPath("$.refunds[0].response").doesNotExist());
        mvc.perform(get("/api/cabinet/returns/" + id).with(asBrand(brand)))
            .andExpect(jsonPath("$.refunds[0].response").exists());
        // Closed with a refund: the item stays counted.
        create(returnJson(order, "DISLIKED", 1)).andExpect(status().isConflict())
            .andExpect(jsonPath("$.error.code").value("RETURN_QUANTITY_EXCEEDED"));
    }

    @Test
    void aCashOnDeliveryReturnIsMarkedRefundedByTheBrand() throws Exception {
        Delivered order = delivered(jdbc, buyer, brand, "cod", 1, new Bought(dress, dressS, "Сукня", "S", 2400, 1));
        UUID id = create(returnJson(order, "DISLIKED", 1)).andExpect(status().isCreated())
            .andExpect(jsonPath("$.paymentMethod").value("COD")).andReturn().id();
        brandAction(id, "approve").andExpect(status().isOk());
        shipBack(id);
        brandAction(id, "receive").andExpect(status().isOk())
            .andExpect(jsonPath("$.status").value("RECEIVED"))
            .andExpect(jsonPath("$.refunds", hasSize(0)));
        brandAction(id, "mark-refunded").andExpect(status().isOk()).andExpect(jsonPath("$.status").value("REFUNDED"));
    }

    @Test
    void aCardReturnCantBeMarkedRefundedByHand() throws Exception {
        Delivered order = deliveredDress(1);
        UUID id = create(returnJson(order, "DISLIKED", 1)).andExpect(status().isCreated()).andReturn().id();
        brandAction(id, "approve");
        shipBack(id);
        jdbc.sql("UPDATE return_requests SET status = 'received' WHERE id = :id").param("id", id).update();
        brandAction(id, "mark-refunded").andExpect(status().isConflict())
            .andExpect(jsonPath("$.error.code").value("INVALID_STATE"));
    }

    // ---------- the exchange ----------

    @Test
    void anExchangeIsAnotherSizeOfTheSameProductInStock() throws Exception {
        Delivered order = deliveredDress(1);
        create(exchangeJson(order, dressS)).andExpect(status().isConflict())
            .andExpect(jsonPath("$.error.code").value("EXCHANGE_VARIANT_UNAVAILABLE"));
        create(exchangeJson(order, dressL)).andExpect(status().isConflict())
            .andExpect(jsonPath("$.error.code").value("EXCHANGE_VARIANT_UNAVAILABLE"));
        create(exchangeJson(order, coatM)).andExpect(status().isConflict())
            .andExpect(jsonPath("$.error.code").value("EXCHANGE_VARIANT_UNAVAILABLE"));
        // Without a variant: not an exchange.
        create("{\"brandOrderId\":\"" + order.brandOrderId() + "\",\"type\":\"EXCHANGE\",\"reason\":\"WRONG_SIZE\","
                + "\"items\":[{\"orderItemId\":\"" + order.itemIds().get(0) + "\",\"quantity\":1}]}")
            .andExpect(status().isBadRequest()).andExpect(jsonPath("$.error.fields.items").value("RETURN_INVALID"));

        create(exchangeJson(order, dressM)).andExpect(status().isCreated())
            .andExpect(jsonPath("$.type").value("EXCHANGE"))
            .andExpect(jsonPath("$.refundAmountUah").value(0))
            .andExpect(jsonPath("$.items[0].exchangeVariantId").value(dressM.toString()))
            .andExpect(jsonPath("$.items[0].exchangeSize").value("M"));
    }

    @Test
    void anExchangeTakesItsStockWhenApprovedAndGivesItBackWhenCancelled() throws Exception {
        Delivered order = deliveredDress(1);
        UUID id = create(exchangeJson(order, dressM)).andExpect(status().isCreated()).andReturn().id();
        assertThat(stock(jdbc, dressM)).isEqualTo(2);
        brandAction(id, "approve").andExpect(status().isOk());
        assertThat(stock(jdbc, dressM)).isEqualTo(1);
        mvc.perform(post("/api/returns/" + id + "/cancel").with(asBuyer(buyer)).with(csrf()))
            .andExpect(jsonPath("$.status").value("CANCELLED"));
        assertThat(stock(jdbc, dressM)).isEqualTo(2);
    }

    @Test
    void anExchangeSoldOutMeanwhileCantBeApproved() throws Exception {
        Delivered order = deliveredDress(1);
        UUID id = create(exchangeJson(order, dressM)).andExpect(status().isCreated()).andReturn().id();
        jdbc.sql("UPDATE product_variants SET stock = 0 WHERE id = :id").param("id", dressM).update();
        brandAction(id, "approve").andExpect(status().isConflict())
            .andExpect(jsonPath("$.error.code").value("OUT_OF_STOCK"));
        assertThat(ReturnsTestSupport.status(jdbc, id)).isEqualTo("requested");
    }

    @Test
    void anExchangeGoesThroughEveryState() throws Exception {
        Delivered order = deliveredDress(1);
        UUID id = create(exchangeJson(order, dressM)).andExpect(status().isCreated()).andReturn().id();
        brandAction(id, "approve");
        shipBack(id);
        brandAction(id, "receive").andExpect(jsonPath("$.status").value("RECEIVED"))
            .andExpect(jsonPath("$.refunds", hasSize(0)));
        mvc.perform(post("/api/cabinet/returns/" + id + "/ship-exchange").with(asBrand(brand)).with(csrf())
                .contentType(MediaType.APPLICATION_JSON).content("{\"ttn\":\"20450000999999\"}"))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.status").value("EXCHANGE_SHIPPED"))
            .andExpect(jsonPath("$.exchangeTtn").value("20450000999999"));
        mvc.perform(post("/api/returns/" + id + "/close").with(asBuyer(buyer)).with(csrf()))
            .andExpect(jsonPath("$.status").value("CLOSED"));
        // The exchange took the new size once; nothing went back to stock by itself.
        assertThat(stock(jdbc, dressM)).isEqualTo(1);
        assertThat(stock(jdbc, dressS)).isEqualTo(5);
    }

    @Test
    void aReturnCantBeShippedAsAnExchange() throws Exception {
        Delivered order = deliveredDress(1);
        UUID id = create(returnJson(order, "DISLIKED", 1)).andExpect(status().isCreated()).andReturn().id();
        jdbc.sql("UPDATE return_requests SET status = 'received', back_ttn = '20450000000002' WHERE id = :id")
            .param("id", id).update();
        mvc.perform(post("/api/cabinet/returns/" + id + "/ship-exchange").with(asBrand(brand)).with(csrf())
                .contentType(MediaType.APPLICATION_JSON).content("{\"ttn\":\"20450000999999\"}"))
            .andExpect(status().isConflict()).andExpect(jsonPath("$.error.code").value("INVALID_STATE"));
    }

    // ---------- rejection, dispute, administrator ----------

    @Test
    void aRejectionNeedsAReasonAndCanBeDisputed() throws Exception {
        Delivered order = deliveredDress(1);
        UUID id = create(returnJson(order, "DISLIKED", 1)).andExpect(status().isCreated()).andReturn().id();
        mvc.perform(post("/api/cabinet/returns/" + id + "/reject").with(asBrand(brand)).with(csrf())
                .contentType(MediaType.APPLICATION_JSON).content("{\"reason\":\"  \"}"))
            .andExpect(status().isBadRequest()).andExpect(jsonPath("$.error.fields.reason").value("RETURN_INVALID"));
        mvc.perform(post("/api/cabinet/returns/" + id + "/reject").with(asBrand(brand)).with(csrf())
                .contentType(MediaType.APPLICATION_JSON).content("{\"reason\":\"Сліди носіння\"}"))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.status").value("REJECTED"))
            .andExpect(jsonPath("$.rejectReason").value("Сліди носіння"));
        // Still counted while it can be disputed.
        create(returnJson(order, "DISLIKED", 1)).andExpect(status().isConflict());

        mvc.perform(post("/api/returns/" + id + "/dispute").with(asBuyer(buyer)).with(csrf())
                .contentType(MediaType.APPLICATION_JSON).content("{\"comment\":\"Річ не носила\"}"))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.status").value("DISPUTE"))
            .andExpect(jsonPath("$.disputeComment").value("Річ не носила"));

        mvc.perform(get("/api/admin/returns").param("status", "DISPUTE").with(asAdmin(adminId)))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$[?(@.id == '" + id + "')]").exists());
        mvc.perform(post("/api/admin/returns/" + id + "/resolve").with(asAdmin(adminId)).with(csrf())
                .contentType(MediaType.APPLICATION_JSON).content("{\"decision\":\"MAYBE\"}"))
            .andExpect(status().isBadRequest()).andExpect(jsonPath("$.error.fields.decision").value("RETURN_INVALID"));
        mvc.perform(post("/api/admin/returns/" + id + "/resolve").with(asAdmin(adminId)).with(csrf())
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"decision\":\"APPROVE\",\"comment\":\"Фото підтверджують\"}"))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.status").value("APPROVED"))
            .andExpect(jsonPath("$.adminComment").value("Фото підтверджують"))
            .andExpect(jsonPath("$.history[-1].actor").value("ADMIN"));
        // The brand goes on with it.
        shipBack(id);
        brandAction(id, "receive").andExpect(jsonPath("$.status").value("REFUNDED"));
    }

    @Test
    void aDisputeTheBuyerLosesClosesAndFreesTheItem() throws Exception {
        Delivered order = deliveredDress(1);
        UUID id = create(returnJson(order, "DISLIKED", 1)).andExpect(status().isCreated()).andReturn().id();
        mvc.perform(post("/api/cabinet/returns/" + id + "/reject").with(asBrand(brand)).with(csrf())
            .contentType(MediaType.APPLICATION_JSON).content("{\"reason\":\"Сліди носіння\"}"));
        mvc.perform(post("/api/returns/" + id + "/dispute").with(asBuyer(buyer)).with(csrf()));
        mvc.perform(post("/api/admin/returns/" + id + "/resolve").with(asAdmin(adminId)).with(csrf())
                .contentType(MediaType.APPLICATION_JSON).content("{\"decision\":\"REJECT\"}"))
            .andExpect(status().isOk()).andExpect(jsonPath("$.status").value("CLOSED"));
        create(returnJson(order, "WRONG_SIZE", 1)).andExpect(status().isCreated());
    }

    @Test
    void stepsOutOfOrderAreRefused() throws Exception {
        Delivered order = deliveredDress(1);
        UUID id = create(returnJson(order, "DISLIKED", 1)).andExpect(status().isCreated()).andReturn().id();
        // Shipped back before the approval, received before it was sent, disputed without a rejection.
        mvc.perform(post("/api/returns/" + id + "/ship-back").with(asBuyer(buyer)).with(csrf())
                .contentType(MediaType.APPLICATION_JSON).content("{\"ttn\":\"20450000123456\"}"))
            .andExpect(status().isConflict()).andExpect(jsonPath("$.error.code").value("INVALID_STATE"));
        brandAction(id, "receive").andExpect(status().isConflict());
        brandAction(id, "retry-refund").andExpect(status().isConflict());
        mvc.perform(post("/api/returns/" + id + "/dispute").with(asBuyer(buyer)).with(csrf()))
            .andExpect(status().isConflict());
        mvc.perform(post("/api/admin/returns/" + id + "/resolve").with(asAdmin(adminId)).with(csrf())
                .contentType(MediaType.APPLICATION_JSON).content("{\"decision\":\"APPROVE\"}"))
            .andExpect(status().isConflict());
        brandAction(id, "approve").andExpect(status().isOk());
        brandAction(id, "approve").andExpect(status().isConflict());
        shipBack(id);
        // Too late to cancel: the item is on its way.
        mvc.perform(post("/api/returns/" + id + "/cancel").with(asBuyer(buyer)).with(csrf()))
            .andExpect(status().isConflict());
        assertThat(ReturnsTestSupport.status(jdbc, id)).isEqualTo("shipped_back");
    }

    // ---------- deadlines and limits ----------

    @Test
    void aBrandSilentFor3DaysSendsTheRequestToTheAdministrator() throws Exception {
        Delivered order = deliveredDress(1);
        UUID silent = create(returnJson(order, "DISLIKED", 1)).andExpect(status().isCreated()).andReturn().id();
        Delivered other = deliveredDress(1);
        UUID fresh = create(returnJson(other, "DISLIKED", 1)).andExpect(status().isCreated()).andReturn().id();
        age(jdbc, silent, 4);
        age(jdbc, fresh, 2);

        service.runDeadlines();

        assertThat(ReturnsTestSupport.status(jdbc, silent)).isEqualTo("dispute");
        assertThat(ReturnsTestSupport.status(jdbc, fresh)).isEqualTo("requested");
        mvc.perform(get("/api/returns/" + silent).with(asBuyer(buyer)))
            .andExpect(jsonPath("$.history[-1].from").value("REQUESTED"))
            .andExpect(jsonPath("$.history[-1].to").value("DISPUTE"))
            .andExpect(jsonPath("$.history[-1].actor").value("SYSTEM"));
        assertThat(jdbc.sql("""
                SELECT actor_id IS NULL FROM return_status_history
                WHERE return_id = :id AND to_status = 'dispute'
                """).param("id", silent).query(Boolean.class).single()).isTrue();
    }

    @Test
    void rejectedAndFinishedRequestsCloseAfter14Days() throws Exception {
        Delivered order = deliveredDress(1);
        UUID id = create(returnJson(order, "DISLIKED", 1)).andExpect(status().isCreated()).andReturn().id();
        mvc.perform(post("/api/cabinet/returns/" + id + "/reject").with(asBrand(brand)).with(csrf())
            .contentType(MediaType.APPLICATION_JSON).content("{\"reason\":\"Сліди носіння\"}"));
        age(jdbc, id, 15);
        service.runDeadlines();
        assertThat(ReturnsTestSupport.status(jdbc, id)).isEqualTo("closed");
    }

    @Test
    void theSixthRequestInAMinuteIsRefused() throws Exception {
        for (int i = 0; i < 5; i++) {
            create(returnJson(deliveredDress(1), "DISLIKED", 1)).andExpect(status().isCreated());
        }
        create(returnJson(deliveredDress(1), "DISLIKED", 1)).andExpect(status().isTooManyRequests())
            .andExpect(jsonPath("$.error.code").value("TOO_MANY_REQUESTS"));
    }

    // ---------- helpers ----------

    /** A created request: its ID from the response. */
    private record Created(ResultActions actions) {
        Created andExpect(org.springframework.test.web.servlet.ResultMatcher matcher) throws Exception {
            actions.andExpect(matcher);
            return this;
        }

        Created andReturn() {
            return this;
        }

        UUID id() throws Exception {
            return UUID.fromString(JsonPath.read(actions.andReturn().getResponse().getContentAsString(), "$.id"));
        }
    }

    private Created create(String json) throws Exception {
        return new Created(mvc.perform(post("/api/returns").with(asBuyer(buyer)).with(csrf())
            .contentType(MediaType.APPLICATION_JSON).content(json)));
    }

    private ResultActions createWithPhotos(String json, MockMultipartFile... photos) throws Exception {
        var request = multipart("/api/returns")
            .file(new MockMultipartFile("request", "", MediaType.APPLICATION_JSON_VALUE,
                json.getBytes(StandardCharsets.UTF_8)));
        for (MockMultipartFile photo : photos) {
            request.file(photo);
        }
        return mvc.perform(request.with(asBuyer(buyer)).with(csrf()));
    }

    private static MockMultipartFile png() {
        return new MockMultipartFile("photos", "photo.png", "image/png", PNG);
    }

    private ResultActions brandAction(UUID id, String action) throws Exception {
        return mvc.perform(post("/api/cabinet/returns/" + id + "/" + action).with(asBrand(brand)).with(csrf()));
    }

    private void shipBack(UUID id) throws Exception {
        mvc.perform(post("/api/returns/" + id + "/ship-back").with(asBuyer(buyer)).with(csrf())
                .contentType(MediaType.APPLICATION_JSON).content("{\"ttn\":\"20450000123456\"}"))
            .andExpect(status().isOk());
    }

    private void saveSetting(String payer) throws Exception {
        mvc.perform(put("/api/cabinet/returns/settings").with(asBrand(brand)).with(csrf())
                .contentType(MediaType.APPLICATION_JSON).content("{\"returnShippingPayer\":\"" + payer + "\"}"))
            .andExpect(status().isOk());
    }

    private static String returnJson(Delivered order, String reason, int quantity) {
        return "{\"brandOrderId\":\"" + order.brandOrderId() + "\",\"type\":\"RETURN\",\"reason\":\"" + reason
            + "\",\"items\":[{\"orderItemId\":\"" + order.itemIds().get(0) + "\",\"quantity\":" + quantity + "}]}";
    }

    private static String returnJsonWithComment(Delivered order, String reason, int quantity, String comment) {
        return "{\"brandOrderId\":\"" + order.brandOrderId() + "\",\"type\":\"RETURN\",\"reason\":\"" + reason
            + "\",\"comment\":\"" + comment + "\",\"items\":[{\"orderItemId\":\"" + order.itemIds().get(0)
            + "\",\"quantity\":" + quantity + "}]}";
    }

    private static String exchangeJson(Delivered order, UUID variantId) {
        return "{\"brandOrderId\":\"" + order.brandOrderId() + "\",\"type\":\"EXCHANGE\",\"reason\":\"WRONG_SIZE\","
            + "\"items\":[{\"orderItemId\":\"" + order.itemIds().get(0) + "\",\"quantity\":1,\"exchangeVariantId\":\""
            + variantId + "\"}]}";
    }

    private int privateImages() {
        return jdbc.sql("SELECT count(*) FROM images WHERE private").query(Integer.class).single();
    }

    private int count(String table) {
        return jdbc.sql("SELECT count(*) FROM " + table + " r JOIN buyer_accounts b ON b.id = r.buyer_id"
            + " WHERE b.id = :buyer").param("buyer", buyer).query(Integer.class).single();
    }
}
