package ua.fulla.returns;

import com.fasterxml.jackson.annotation.JsonInclude;
import com.fasterxml.jackson.annotation.JsonInclude.Include;
import java.time.Instant;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import ua.fulla.returns.ReturnValues.Actor;
import ua.fulla.returns.ReturnValues.Payer;
import ua.fulla.returns.ReturnValues.PayerSetting;
import ua.fulla.returns.ReturnValues.Reason;
import ua.fulla.returns.ReturnValues.ReturnType;
import ua.fulla.returns.ReturnValues.Status;

/** The JSON of the returns API (ADR-0034, api.md §2.6). */
final class ReturnViews {

    private ReturnViews() {}

    // ---------- requests ----------

    /** One line of a new request. {@code exchangeVariantId}: only for an EXCHANGE. */
    record LineRequest(UUID orderItemId, Integer quantity, UUID exchangeVariantId) {}

    /** {@code POST /api/returns}: the JSON part «request» (the photos are the parts «photos»). */
    record CreateRequest(UUID brandOrderId, String type, String reason, String comment, List<LineRequest> items) {}

    record TtnRequest(String ttn) {}

    record ReasonRequest(String reason) {}

    record CommentRequest(String comment) {}

    record ResolveRequest(String decision, String comment) {}

    /** Where the buyer sends the item back: a Nova Poshta branch and who gets it. */
    record ReturnAddress(String recipient, String phone, String city, String warehouse) {}

    /** {@code returnAddress} null = none (removed). */
    record SettingsRequest(String returnShippingPayer, ReturnAddress returnAddress) {}

    // ---------- responses ----------

    /** {@code GET /api/returns/options}: what the buyer may ask for, and who pays the shipping, before sending. */
    record Options(UUID brandOrderId, String orderNumber, String brandName, Instant deliveredAt, Instant deadline,
            boolean open, String paymentMethod, PayerSetting returnShippingPayer, Map<Reason, Payer> shippingPayerByReason,
            List<String> photoRequiredFor, List<OptionLine> items) {}

    record OptionLine(UUID orderItemId, String productName, String size, String color,
            @JsonInclude(Include.NON_NULL) String photoUrl, int unitPriceUah, int quantity, int returnableQuantity,
            List<ExchangeOption> exchangeOptions) {}

    /** Another size / colour of the same product that is in stock ({@code stock} null = unknown, can be ordered). */
    record ExchangeOption(UUID variantId, String size, String color, Integer stock) {}

    record Summary(UUID id, Status status, ReturnType type, Reason reason, String orderNumber, String brandName,
            int itemsCount, int refundAmountUah, String paymentMethod, List<SummaryLine> items, Instant createdAt,
            Instant updatedAt) {}

    /** A line of a list card: «Сукня · S → M × 1». */
    record SummaryLine(String productName, String size, String color, int quantity,
            @JsonInclude(Include.NON_NULL) String exchangeSize,
            @JsonInclude(Include.NON_NULL) String exchangeColor) {}

    record Line(UUID orderItemId, String productName, String size, String color,
            @JsonInclude(Include.NON_NULL) String photoUrl, int unitPriceUah, int quantity,
            @JsonInclude(Include.NON_NULL) UUID exchangeVariantId,
            @JsonInclude(Include.NON_NULL) String exchangeSize,
            @JsonInclude(Include.NON_NULL) String exchangeColor) {}

    record HistoryEntry(@JsonInclude(Include.NON_NULL) Status from, Status to, Actor actor,
            @JsonInclude(Include.NON_NULL) String note, Instant at) {}

    /** One refund attempt; {@code response} (LiqPay's answer) only for the brand and the administrator. */
    record Refund(int amountUah, String result, @JsonInclude(Include.NON_NULL) String response, Instant at) {}

    record Details(UUID id, Status status, ReturnType type, Reason reason,
            @JsonInclude(Include.NON_NULL) String comment, Payer shippingPayer, String paymentMethod,
            int refundAmountUah, String orderNumber, UUID brandOrderId, String brandName, Instant deliveredAt,
            @JsonInclude(Include.NON_NULL) String rejectReason,
            @JsonInclude(Include.NON_NULL) String disputeComment,
            @JsonInclude(Include.NON_NULL) String adminComment,
            @JsonInclude(Include.NON_NULL) String backTtn,
            @JsonInclude(Include.NON_NULL) String exchangeTtn,
            @JsonInclude(Include.NON_NULL) ReturnAddress returnAddress,
            List<Line> items, List<String> photos, List<HistoryEntry> history, List<Refund> refunds,
            Instant createdAt, Instant updatedAt) {}

    record Settings(PayerSetting returnShippingPayer, Map<Reason, Payer> shippingPayerByReason,
            @JsonInclude(Include.NON_NULL) ReturnAddress returnAddress) {}

    /** {@code GET /api/returns/eligible}: brand orders that can still get a request. */
    record Eligible(UUID brandOrderId, String orderNumber, String brandName, Instant deliveredAt, Instant deadline,
            int returnableQuantity) {}
}
