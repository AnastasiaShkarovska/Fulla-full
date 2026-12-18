package ua.fulla.returns;

import java.time.Duration;
import java.time.Instant;
import java.util.ArrayList;
import java.util.EnumMap;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.Set;
import java.util.UUID;
import java.util.function.Function;
import java.util.stream.Collectors;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.boot.context.properties.EnableConfigurationProperties;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.transaction.support.TransactionSynchronization;
import org.springframework.transaction.support.TransactionSynchronizationManager;
import org.springframework.transaction.support.TransactionTemplate;
import ua.fulla.common.ApiException;
import ua.fulla.common.AttemptLimiter;
import ua.fulla.common.ErrorCode;
import ua.fulla.images.ImageService;
import ua.fulla.payments.PaymentService;
import ua.fulla.products.ProductVariant;
import ua.fulla.products.VariantOffer;
import ua.fulla.products.VariantService;
import ua.fulla.returns.ReturnRepository.OrderLine;
import ua.fulla.returns.ReturnRepository.OrderPart;
import ua.fulla.returns.ReturnRepository.ReturnRow;
import ua.fulla.returns.ReturnRepository.Scope;
import ua.fulla.returns.ReturnValues.Actor;
import ua.fulla.returns.ReturnValues.Decision;
import ua.fulla.returns.ReturnValues.Payer;
import ua.fulla.returns.ReturnValues.PayerSetting;
import ua.fulla.returns.ReturnValues.Reason;
import ua.fulla.returns.ReturnValues.ReturnType;
import ua.fulla.returns.ReturnValues.Status;

/**
 * Returns and exchanges (ADR-0034): the rules of a request, its state machine, the refund
 * through the brand's LiqPay and the deadlines. Every state change is one conditional UPDATE
 * from the state that was read, plus a history row, in one transaction; another account's
 * request is unknown (404). Logs IDs and states, never a comment, a photo or a key.
 */
@Service
@EnableConfigurationProperties(ReturnProperties.class)
public class ReturnService {

    private static final Logger log = LoggerFactory.getLogger(ReturnService.class);

    static final int MAX_COMMENT = 500;
    static final int MAX_PHOTOS = 3;
    static final int MAX_LINES = 50;
    /** What the brand gets with no saved rule: the seller pays for its own faults. */
    static final PayerSetting DEFAULT_PAYER = PayerSetting.BRAND_IF_DEFECT;

    private final ReturnRepository repository;
    private final ReturnProperties properties;
    private final ReturnMailer mailer;
    private final VariantService variants;
    private final ImageService images;
    private final PaymentService payments;
    private final TransactionTemplate tx;
    private final AttemptLimiter createLimiter;

    ReturnService(ReturnRepository repository, ReturnProperties properties, VariantService variants,
            ImageService images, PaymentService payments, PlatformTransactionManager transactions,
            ReturnMailer mailer) {
        this.repository = repository;
        this.mailer = mailer;
        this.properties = properties;
        this.variants = variants;
        this.images = images;
        this.payments = payments;
        this.tx = new TransactionTemplate(transactions);
        this.createLimiter = AttemptLimiter.perMinute(properties.maxRequestsPerMinute(),
            "Too many return requests, try again in a minute");
    }

    /** One photo of a new request, as it came (checked by ImageService). */
    record Photo(byte[] bytes) {}

    // =====================================================================================
    // Buyer
    // =====================================================================================

    /** What the buyer may ask about a brand order, and who would pay the shipping, before sending. */
    @Transactional
    ReturnViews.Options options(UUID buyerId, UUID brandOrderId) {
        OrderPart part = brandOrderId == null ? null : repository.buyerOrderPart(buyerId, brandOrderId).orElse(null);
        if (part == null) {
            throw notFound();
        }
        PayerSetting setting = payerSetting(part.brandId());
        List<ReturnViews.OptionLine> lines = new ArrayList<>();
        Map<UUID, List<ProductVariant>> byProduct = new LinkedHashMap<>();
        for (OrderLine line : repository.orderLines(part.id())) {
            List<ProductVariant> productVariants = byProduct.computeIfAbsent(line.productId(), this::inStockVariants);
            List<ReturnViews.ExchangeOption> exchange = productVariants.stream()
                .filter(v -> !v.id().equals(line.variantId()))
                .map(v -> new ReturnViews.ExchangeOption(v.id(), v.size(), v.color(), v.stock()))
                .toList();
            lines.add(new ReturnViews.OptionLine(line.id(), line.productName(), line.size(), line.color(),
                line.photoUrl(), line.unitPriceUah(), line.quantity(), line.returnable(), exchange));
        }
        return new ReturnViews.Options(part.id(), part.orderNumber(), part.brandName(), part.deliveredAt(),
            deadline(part), isOpen(part), part.paymentMethod().toUpperCase(java.util.Locale.ROOT), setting,
            payerByReason(setting),
            List.of(Reason.DEFECT.name(), Reason.WRONG_ITEM.name()), lines);
    }

    /**
     * A new request. Field checks first (400, the first wrong field in form order); then, under
     * a lock of the brand order: it is the buyer's (404), delivered and within 14 days (409),
     * the lines are its own and not claimed yet (409), an exchange variant is in stock (409).
     * The photos are stored in the same transaction: a failure stores none.
     */
    @Transactional
    ReturnViews.Details create(UUID buyerId, ReturnViews.CreateRequest body, List<Photo> photos) {
        createLimiter.check("return:" + buyerId);
        ReturnViews.CreateRequest request = body == null
            ? new ReturnViews.CreateRequest(null, null, null, null, null) : body;
        List<Photo> files = photos == null ? List.of() : photos.stream().filter(p -> p.bytes().length > 0).toList();

        Map<String, ErrorCode> fields = new LinkedHashMap<>();
        if (request.brandOrderId() == null) {
            fields.put("brandOrderId", ErrorCode.RETURN_INVALID);
        }
        ReturnType type = ReturnValues.parse(ReturnType.class, request.type());
        if (type == null) {
            fields.put("type", ErrorCode.RETURN_INVALID);
        }
        Reason reason = ReturnValues.parse(Reason.class, request.reason());
        if (reason == null) {
            fields.put("reason", ErrorCode.RETURN_INVALID);
        }
        List<ReturnViews.LineRequest> items = request.items() == null ? List.of() : request.items();
        if (!linesValid(items, type)) {
            fields.put("items", ErrorCode.RETURN_INVALID);
        }
        String comment = clean(request.comment());
        if (comment != null && comment.length() > MAX_COMMENT) {
            fields.put("comment", ErrorCode.RETURN_INVALID);
        }
        if (files.size() > MAX_PHOTOS) {
            fields.put("photos", ErrorCode.RETURN_INVALID);
        } else if (reason != null && reason.brandsFault() && files.isEmpty()) {
            fields.put("photos", ErrorCode.RETURN_PHOTO_REQUIRED);
        }
        if (!fields.isEmpty()) {
            throw new ApiException(HttpStatus.BAD_REQUEST, fields.values().iterator().next(),
                "The return request is not valid", fields);
        }

        repository.lockBrandOrder(request.brandOrderId());
        OrderPart part = repository.buyerOrderPart(buyerId, request.brandOrderId()).orElseThrow(ReturnService::notFound);
        if (!isOpen(part)) {
            throw new ApiException(HttpStatus.CONFLICT, ErrorCode.RETURN_WINDOW_CLOSED,
                "Returns are possible within " + properties.windowDays() + " days after delivery");
        }
        Map<UUID, OrderLine> bought = repository.orderLines(part.id()).stream()
            .collect(Collectors.toMap(OrderLine::id, Function.identity()));
        List<ReturnRepository.NewLine> lines = new ArrayList<>();
        long itemsUah = 0;
        for (ReturnViews.LineRequest item : items) {
            OrderLine line = bought.get(item.orderItemId());
            if (line == null) {
                throw new ApiException(HttpStatus.BAD_REQUEST, ErrorCode.RETURN_INVALID,
                    "A line is not of this brand order", Map.of("items", ErrorCode.RETURN_INVALID));
            }
            if (item.quantity() > line.returnable()) {
                throw new ApiException(HttpStatus.CONFLICT, ErrorCode.RETURN_QUANTITY_EXCEEDED,
                    "More items than were bought and are not returned yet");
            }
            lines.add(new ReturnRepository.NewLine(line.id(), item.quantity(), line.unitPriceUah(),
                type == ReturnType.EXCHANGE ? item.exchangeVariantId() : null));
            itemsUah += (long) item.quantity() * line.unitPriceUah();
        }
        if (type == ReturnType.EXCHANGE) {
            checkExchange(items, bought);
        }
        // What the buyer actually paid for these lines: the brand order's discounts in proportion.
        int refund = type == ReturnType.RETURN
            ? (int) (itemsUah * part.amountUah() / Math.max(1, part.subtotalUah()))
            : 0;
        Payer payer = payerSetting(part.brandId()).payerFor(reason);

        UUID id = repository.insert(part, buyerId, type, reason, comment, payer, refund);
        lines.forEach(line -> repository.insertLine(id, line));
        for (int i = 0; i < files.size(); i++) {
            repository.insertPhoto(id, images.uploadPrivate(files.get(i).bytes()), i);
        }
        record(id, null, Status.REQUESTED, Actor.BUYER, buyerId, null);
        log.info("Return request {} ({}) for brand order {}", id, type, part.id());
        return details(id, Scope.buyer(buyerId), Side.BUYER);
    }

    @Transactional(readOnly = true)
    List<ReturnViews.Summary> buyerList(UUID buyerId) {
        return summaries(repository.list(Scope.buyer(buyerId), null));
    }

    @Transactional(readOnly = true)
    ReturnViews.Details buyerDetails(UUID buyerId, UUID id) {
        return details(id, Scope.buyer(buyerId), Side.BUYER);
    }

    /** «Скасувати»: before the item is sent back. An approved exchange gives its stock back. */
    @Transactional
    ReturnViews.Details cancel(UUID buyerId, UUID id) {
        Scope scope = Scope.buyer(buyerId);
        ReturnRow row = load(id, scope);
        move(row, scope, Set.of(Status.REQUESTED, Status.APPROVED), Status.CANCELLED, Map.of(), Actor.BUYER, buyerId,
            null);
        if (row.status() == Status.APPROVED && row.type() == ReturnType.EXCHANGE) {
            repository.exchangeQuantities(id).forEach(variants::giveBack);
        }
        return details(id, scope, Side.BUYER);
    }

    /** The buyer sent the item back: the Nova Poshta waybill (14 digits). */
    @Transactional
    ReturnViews.Details shipBack(UUID buyerId, UUID id, String ttn) {
        String clean = ttn(ttn);
        Scope scope = Scope.buyer(buyerId);
        ReturnRow row = load(id, scope);
        move(row, scope, Set.of(Status.APPROVED), Status.SHIPPED_BACK, Map.of("back_ttn", clean), Actor.BUYER,
            buyerId, null);
        return details(id, scope, Side.BUYER);
    }

    /** «Оскаржити»: a rejected request goes to the administrator. */
    @Transactional
    ReturnViews.Details dispute(UUID buyerId, UUID id, String comment) {
        String text = optionalText(comment, "comment");
        Scope scope = Scope.buyer(buyerId);
        ReturnRow row = load(id, scope);
        Map<String, Object> set = new LinkedHashMap<>();
        set.put("dispute_comment", text);
        move(row, scope, Set.of(Status.REJECTED), Status.DISPUTE, set, Actor.BUYER, buyerId, text);
        return details(id, scope, Side.BUYER);
    }

    /** The buyer confirms the money or the new item came: closed before the 14 days. */
    @Transactional
    ReturnViews.Details close(UUID buyerId, UUID id) {
        Scope scope = Scope.buyer(buyerId);
        ReturnRow row = load(id, scope);
        move(row, scope, Set.of(Status.REFUNDED, Status.EXCHANGE_SHIPPED), Status.CLOSED, Map.of(), Actor.BUYER,
            buyerId, null);
        return details(id, scope, Side.BUYER);
    }

    // =====================================================================================
    // Brand
    // =====================================================================================

    @Transactional(readOnly = true)
    List<ReturnViews.Summary> brandList(UUID brandId, String status) {
        return summaries(repository.list(Scope.brand(brandId), statusFilter(status)));
    }

    @Transactional(readOnly = true)
    ReturnViews.Details brandDetails(UUID brandId, UUID id) {
        return details(id, Scope.brand(brandId), Side.BRAND);
    }

    /** «Погодити». An exchange takes the new sizes from stock now (none left → 409 OUT_OF_STOCK). */
    @Transactional
    ReturnViews.Details approve(UUID brandId, UUID id) {
        Scope scope = Scope.brand(brandId);
        ReturnRow row = load(id, scope);
        move(row, scope, Set.of(Status.REQUESTED), Status.APPROVED, Map.of(), Actor.BRAND, brandId, null);
        if (row.type() == ReturnType.EXCHANGE) {
            takeExchangeStock(id);
        }
        return details(id, scope, Side.BRAND);
    }

    /** «Відхилити» with a reason (1–500 characters). */
    @Transactional
    ReturnViews.Details reject(UUID brandId, UUID id, String reason) {
        String text = requiredText(reason, "reason");
        Scope scope = Scope.brand(brandId);
        ReturnRow row = load(id, scope);
        Map<String, Object> set = new LinkedHashMap<>();
        set.put("reject_reason", text);
        move(row, scope, Set.of(Status.REQUESTED), Status.REJECTED, set, Actor.BRAND, brandId, text);
        return details(id, scope, Side.BRAND);
    }

    /**
     * «Річ отримано». A card RETURN is refunded right away through the brand's LiqPay: RECEIVED is
     * committed first, then the call, then REFUNDED or REFUND_FAILED. An exchange waits for the
     * new waybill; a COD return waits for «Кошти повернено».
     */
    ReturnViews.Details receive(UUID brandId, UUID id) {
        Scope scope = Scope.brand(brandId);
        ReturnRow row = tx.execute(status -> {
            ReturnRow current = load(id, scope);
            move(current, scope, Set.of(Status.SHIPPED_BACK), Status.RECEIVED, Map.of(), Actor.BRAND, brandId, null);
            return current;
        });
        if (refundsByCard(row)) {
            refund(row, scope, brandId);
        }
        return tx.execute(status -> details(id, scope, Side.BRAND));
    }

    /**
     * «Спробувати ще» after REFUND_FAILED. The request goes back to RECEIVED first (one
     * conditional UPDATE), so two clicks can't send two refunds at once.
     */
    ReturnViews.Details retryRefund(UUID brandId, UUID id) {
        Scope scope = Scope.brand(brandId);
        ReturnRow row = tx.execute(status -> {
            ReturnRow current = load(id, scope);
            move(current, scope, Set.of(Status.REFUND_FAILED), Status.RECEIVED, Map.of(), Actor.BRAND, brandId,
                null);
            return current;
        });
        refund(row, scope, brandId);
        return tx.execute(status -> details(id, scope, Side.BRAND));
    }

    /** «Кошти повернено»: a cash-on-delivery return the brand paid back itself. */
    @Transactional
    ReturnViews.Details markRefunded(UUID brandId, UUID id) {
        Scope scope = Scope.brand(brandId);
        ReturnRow row = load(id, scope);
        if (row.type() != ReturnType.RETURN || refundsByCard(row)) {
            throw invalidState();
        }
        move(row, scope, Set.of(Status.RECEIVED), Status.REFUNDED, Map.of("refunded_at", now()), Actor.BRAND,
            brandId, null);
        return details(id, scope, Side.BRAND);
    }

    /** The new item of an exchange is on its way: its waybill. */
    @Transactional
    ReturnViews.Details shipExchange(UUID brandId, UUID id, String ttn) {
        String clean = ttn(ttn);
        Scope scope = Scope.brand(brandId);
        ReturnRow row = load(id, scope);
        if (row.type() != ReturnType.EXCHANGE) {
            throw invalidState();
        }
        Map<String, Object> set = new LinkedHashMap<>();
        set.put("exchange_ttn", clean);
        set.put("exchange_shipped_at", now());
        move(row, scope, Set.of(Status.RECEIVED), Status.EXCHANGE_SHIPPED, set, Actor.BRAND, brandId, null);
        return details(id, scope, Side.BRAND);
    }

    @Transactional(readOnly = true)
    ReturnViews.Settings settings(UUID brandId) {
        Optional<ReturnRepository.SettingsRow> row = repository.settings(brandId);
        PayerSetting setting = row.map(ReturnRepository.SettingsRow::payer).orElse(DEFAULT_PAYER);
        return new ReturnViews.Settings(setting, payerByReason(setting),
            row.map(ReturnRepository.SettingsRow::address).map(ReturnService::view).orElse(null));
    }

    /**
     * Changes the rule for new requests only: every request keeps the payer it was made with. The
     * address is where buyers send items back; null removes it.
     */
    @Transactional
    ReturnViews.Settings saveSettings(UUID brandId, ReturnViews.SettingsRequest body) {
        PayerSetting setting = ReturnValues.parse(PayerSetting.class,
            body == null ? null : body.returnShippingPayer());
        if (setting == null) {
            throw new ApiException(HttpStatus.BAD_REQUEST, ErrorCode.RETURN_INVALID,
                "returnShippingPayer is BUYER, BRAND or BRAND_IF_DEFECT",
                Map.of("returnShippingPayer", ErrorCode.RETURN_INVALID));
        }
        ReturnRepository.Address address = address(body.returnAddress());
        repository.saveSettings(brandId, setting, address);
        log.info("Brand {} set the return shipping payer to {} (address {})", brandId, setting,
            address == null ? "none" : "set");
        return settings(brandId);
    }

    /** All four fields, or the whole address left out; the phone as +380XXXXXXXXX. */
    private static ReturnRepository.Address address(ReturnViews.ReturnAddress raw) {
        if (raw == null) {
            return null;
        }
        Map<String, ErrorCode> fields = new LinkedHashMap<>();
        String recipient = text(raw.recipient(), 100, "returnAddress.recipient", fields);
        String phone = phone(raw.phone());
        if (phone == null) {
            fields.put("returnAddress.phone", ErrorCode.RETURN_INVALID);
        }
        String city = text(raw.city(), 200, "returnAddress.city", fields);
        String warehouse = text(raw.warehouse(), 300, "returnAddress.warehouse", fields);
        if (!fields.isEmpty()) {
            throw new ApiException(HttpStatus.BAD_REQUEST, ErrorCode.RETURN_INVALID,
                "The return address needs a recipient, a +380 phone, a city and a branch", fields);
        }
        return new ReturnRepository.Address(recipient, phone, city, warehouse);
    }

    private static String text(String raw, int max, String field, Map<String, ErrorCode> fields) {
        String clean = raw == null ? "" : raw.strip();
        if (clean.isEmpty() || clean.length() > max) {
            fields.put(field, ErrorCode.RETURN_INVALID);
            return null;
        }
        return clean;
    }

    /** «+380 67 123 45 67», «067 123 45 67», «380671234567» → +380671234567; else null. */
    static String phone(String raw) {
        if (raw == null) {
            return null;
        }
        String digits = raw.replaceAll("[\\s()\\-]", "");
        if (digits.startsWith("+")) {
            digits = digits.substring(1);
        }
        if (digits.matches("380\\d{9}")) {
            return "+" + digits;
        }
        if (digits.matches("0\\d{9}")) {
            return "+38" + digits;
        }
        return null;
    }

    private static ReturnViews.ReturnAddress view(ReturnRepository.Address a) {
        return a == null ? null : new ReturnViews.ReturnAddress(a.recipient(), a.phone(), a.city(), a.warehouse());
    }

    /** The buyer's brand orders that can still get a request (delivered ≤ 14 days ago, an item left). */
    @Transactional(readOnly = true)
    List<ReturnViews.Eligible> eligible(UUID buyerId) {
        return repository.eligible(buyerId, properties.windowDays()).stream()
            .map(e -> new ReturnViews.Eligible(e.brandOrderId(), e.orderNumber(), e.brandName(), e.deliveredAt(),
                e.deliveredAt().plus(Duration.ofDays(properties.windowDays())), e.returnable()))
            .toList();
    }

    // =====================================================================================
    // Administrator
    // =====================================================================================

    @Transactional(readOnly = true)
    List<ReturnViews.Summary> adminList(String status) {
        return summaries(repository.list(Scope.ANY, statusFilter(status)));
    }

    @Transactional(readOnly = true)
    ReturnViews.Details adminDetails(UUID id) {
        return details(id, Scope.ANY, Side.ADMIN);
    }

    /** A dispute: APPROVE → the brand goes on with it (an exchange takes its stock), REJECT → closed. */
    @Transactional
    ReturnViews.Details resolve(UUID adminId, UUID id, ReturnViews.ResolveRequest body) {
        Decision decision = ReturnValues.parse(Decision.class, body == null ? null : body.decision());
        if (decision == null) {
            throw new ApiException(HttpStatus.BAD_REQUEST, ErrorCode.RETURN_INVALID, "decision is APPROVE or REJECT",
                Map.of("decision", ErrorCode.RETURN_INVALID));
        }
        String comment = optionalText(body.comment(), "comment");
        ReturnRow row = load(id, Scope.ANY);
        Map<String, Object> set = new LinkedHashMap<>();
        set.put("admin_comment", comment);
        Status to = decision == Decision.APPROVE ? Status.APPROVED : Status.CLOSED;
        move(row, Scope.ANY, Set.of(Status.DISPUTE), to, set, Actor.ADMIN, adminId, comment);
        if (to == Status.APPROVED && row.type() == ReturnType.EXCHANGE) {
            takeExchangeStock(id);
        }
        return details(id, Scope.ANY, Side.ADMIN);
    }

    // =====================================================================================
    // Photos, deadlines
    // =====================================================================================

    /** A photo of a request the caller may see; anything else is unknown (404). */
    @Transactional(readOnly = true)
    ImageService.PrivateImage photo(Side side, UUID ownerId, UUID id, UUID imageId) {
        Scope scope = switch (side) {
            case BUYER -> Scope.buyer(ownerId);
            case BRAND -> Scope.brand(ownerId);
            case ADMIN -> Scope.ANY;
        };
        load(id, scope);
        if (imageId == null || !repository.hasPhoto(id, imageId)) {
            throw notFound();
        }
        return images.privateImage(imageId).orElseThrow(ReturnService::notFound);
    }

    /**
     * The deadlines (the scheduled job): a brand silent for 3 days → DISPUTE; a rejection not
     * disputed, a refund or a sent exchange → CLOSED after 14 days. Returns how many moved.
     */
    @Transactional
    public int runDeadlines() {
        int moved = 0;
        moved += overdue(Status.REQUESTED, Status.DISPUTE, properties.brandResponseDays());
        moved += overdue(Status.REJECTED, Status.CLOSED, properties.closeAfterDays());
        moved += overdue(Status.REFUNDED, Status.CLOSED, properties.closeAfterDays());
        moved += overdue(Status.EXCHANGE_SHIPPED, Status.CLOSED, properties.closeAfterDays());
        return moved;
    }

    private int overdue(Status from, Status to, int days) {
        List<UUID> ids = repository.moveOverdue(from, to, days);
        for (UUID id : ids) {
            record(id, from, to, Actor.SYSTEM, null, null);
            log.info("Return request {}: {} for {} days → {}", id, from, days, to);
        }
        return ids.size();
    }

    // =====================================================================================
    // helpers
    // =====================================================================================

    enum Side { BUYER, BRAND, ADMIN }

    private void refund(ReturnRow row, Scope scope, UUID brandId) {
        PaymentService.RefundAttempt attempt = payments.refund(row.brandOrderId(), row.refundAmountUah());
        tx.executeWithoutResult(status -> {
            repository.insertRefund(row.id(), attempt.paymentId(), attempt.amountUah(),
                attempt.status().name().toLowerCase(java.util.Locale.ROOT), attempt.response());
            boolean ok = attempt.status() == PaymentService.RefundStatus.SUCCESS;
            Status to = ok ? Status.REFUNDED : Status.REFUND_FAILED;
            Map<String, Object> set = ok ? Map.of("refunded_at", now()) : Map.of();
            if (repository.transition(row.id(), scope, Status.RECEIVED, to, set)) {
                record(row.id(), Status.RECEIVED, to, Actor.BRAND, brandId,
                    "LiqPay: " + attempt.status().name());
            }
        });
        log.info("Return request {}: refund {} UAH → {}", row.id(), attempt.amountUah(), attempt.status());
    }

    private static boolean refundsByCard(ReturnRow row) {
        return row.type() == ReturnType.RETURN && "card".equals(row.paymentMethod());
    }

    private void takeExchangeStock(UUID id) {
        for (Map.Entry<UUID, Integer> entry : repository.exchangeQuantities(id).entrySet()) {
            if (!variants.take(entry.getKey(), entry.getValue())) {
                // Rolls back the approval and the sizes taken before.
                throw new ApiException(HttpStatus.CONFLICT, ErrorCode.OUT_OF_STOCK,
                    "The exchange size is no longer in stock");
            }
        }
    }

    /**
     * The state change: allowed only from {@code allowed}, and only from the state that was read
     * (the conditional UPDATE). 0 rows = someone else moved it meanwhile → 409.
     */
    private void move(ReturnRow row, Scope scope, Set<Status> allowed, Status to, Map<String, Object> set,
            Actor actor, UUID actorId, String note) {
        if (!allowed.contains(row.status()) || !repository.transition(row.id(), scope, row.status(), to, set)) {
            throw invalidState();
        }
        record(row.id(), row.status(), to, actor, actorId, note);
        log.info("Return request {}: {} → {} by {}", row.id(), row.status(), to, actor);
    }

    /**
     * Writes a step of the history and, once the transaction commits, its letters (ReturnMailer):
     * the brand about a new request, the buyer about every status.
     */
    private void record(UUID id, Status from, Status to, Actor actor, UUID actorId, String note) {
        repository.history(id, from, to, actor, actorId, note);
        // The buyer sees the brand's reason, not the payment system's answer.
        String shown = to == Status.REJECTED ? note : null;
        afterCommit(() -> repository.contacts(id).ifPresent(contacts -> {
            if (from == null) {
                mailer.newRequest(contacts);
            }
            mailer.statusChanged(contacts, to, shown);
        }));
    }

    private static void afterCommit(Runnable action) {
        if (!TransactionSynchronizationManager.isSynchronizationActive()) {
            safely(action);
            return;
        }
        TransactionSynchronizationManager.registerSynchronization(new TransactionSynchronization() {
            @Override
            public void afterCommit() {
                safely(action);
            }
        });
    }

    private static void safely(Runnable action) {
        try {
            action.run();
        } catch (RuntimeException e) {
            log.warn("Return letters failed", e);
        }
    }

    private ReturnRow load(UUID id, Scope scope) {
        if (id == null) {
            throw notFound();
        }
        return repository.find(id, scope).orElseThrow(ReturnService::notFound);
    }

    private ReturnViews.Details details(UUID id, Scope scope, Side side) {
        ReturnRow row = load(id, scope);
        String photoBase = switch (side) {
            case BUYER -> "/api/returns/";
            case BRAND -> "/api/cabinet/returns/";
            case ADMIN -> "/api/admin/returns/";
        } + id + "/photos/";
        List<ReturnViews.Line> lines = repository.lines(id).stream()
            .map(l -> new ReturnViews.Line(l.orderItemId(), l.productName(), l.size(), l.color(), l.photoUrl(),
                l.unitPriceUah(), l.quantity(), l.exchangeVariantId(), l.exchangeSize(), l.exchangeColor()))
            .toList();
        List<ReturnViews.HistoryEntry> history = repository.history(id).stream()
            .map(h -> new ReturnViews.HistoryEntry(h.from(), h.to(), h.actor(), h.note(), h.at()))
            .toList();
        List<ReturnViews.Refund> refunds = repository.refunds(id).stream()
            .map(r -> new ReturnViews.Refund(r.amountUah(), r.result().toUpperCase(java.util.Locale.ROOT),
                side == Side.BUYER ? null : r.response(), r.at()))
            .toList();
        return new ReturnViews.Details(row.id(), row.status(), row.type(), row.reason(), row.comment(),
            row.shippingPayer(), row.paymentMethod().toUpperCase(java.util.Locale.ROOT), row.refundAmountUah(),
            row.orderNumber(), row.brandOrderId(), row.brandName(), row.deliveredAt(), row.rejectReason(),
            row.disputeComment(), row.adminComment(), row.backTtn(), row.exchangeTtn(),
            ADDRESS_SHOWN.contains(row.status())
                ? repository.settings(row.brandId()).map(ReturnRepository.SettingsRow::address)
                    .map(ReturnService::view).orElse(null)
                : null,
            lines,
            repository.photos(id).stream().map(photo -> photoBase + photo).toList(), history, refunds,
            row.createdAt(), row.updatedAt());
    }

    private List<ReturnViews.Summary> summaries(List<ReturnRepository.SummaryRow> rows) {
        Map<UUID, List<ReturnRepository.LineRow>> lines =
            repository.linesOf(rows.stream().map(ReturnRepository.SummaryRow::id).toList());
        return rows.stream().map(r -> new ReturnViews.Summary(r.id(), r.status(), r.type(), r.reason(),
            r.orderNumber(), r.brandName(), r.itemsCount(), r.refundAmountUah(),
            r.paymentMethod().toUpperCase(java.util.Locale.ROOT),
            lines.getOrDefault(r.id(), List.of()).stream()
                .map(l -> new ReturnViews.SummaryLine(l.productName(), l.size(), l.color(), l.quantity(),
                    l.exchangeSize(), l.exchangeColor()))
                .toList(),
            r.createdAt(), r.updatedAt()))
            .toList();
    }

    private static Status statusFilter(String status) {
        if (status == null || status.isBlank()) {
            return null;
        }
        Status parsed = ReturnValues.parse(Status.class, status);
        if (parsed == null) {
            throw new ApiException(HttpStatus.BAD_REQUEST, ErrorCode.VALIDATION_FAILED, "Unknown status",
                Map.of("status", ErrorCode.VALIDATION_FAILED));
        }
        return parsed;
    }

    private PayerSetting payerSetting(UUID brandId) {
        return repository.settings(brandId).map(ReturnRepository.SettingsRow::payer).orElse(DEFAULT_PAYER);
    }

    /** States in which the buyer needs the brand's address (approved, on the way back, and after). */
    private static final Set<Status> ADDRESS_SHOWN = Set.of(Status.APPROVED, Status.SHIPPED_BACK, Status.RECEIVED,
        Status.REFUND_FAILED, Status.REFUNDED, Status.EXCHANGE_SHIPPED);

    private static Map<Reason, Payer> payerByReason(PayerSetting setting) {
        Map<Reason, Payer> map = new EnumMap<>(Reason.class);
        for (Reason reason : Reason.values()) {
            map.put(reason, setting.payerFor(reason));
        }
        return map;
    }

    private Instant deadline(OrderPart part) {
        return part.deliveredAt() == null ? null : part.deliveredAt().plus(Duration.ofDays(properties.windowDays()));
    }

    private boolean isOpen(OrderPart part) {
        return "delivered".equals(part.status()) && part.deliveredAt() != null && Instant.now().isBefore(deadline(part));
    }

    /** The active variants of the product that are in stock (unknown stock counts as in stock). */
    private List<ProductVariant> inStockVariants(UUID productId) {
        // Asked first: publicVariants answers 404 for an unpublished card, and an exception of a
        // transactional call would mark this whole transaction for rollback even when caught.
        if (!variants.purchasable(productId)) {
            return List.of();
        }
        return variants.publicVariants(productId).variants().stream().filter(ProductVariant::available).toList();
    }

    private static boolean linesValid(List<ReturnViews.LineRequest> items, ReturnType type) {
        if (items.isEmpty() || items.size() > MAX_LINES) {
            return false;
        }
        Set<UUID> seen = new HashSet<>();
        for (ReturnViews.LineRequest item : items) {
            if (item == null || item.orderItemId() == null || !seen.add(item.orderItemId())
                    || item.quantity() == null || item.quantity() < 1 || item.quantity() > 99) {
                return false;
            }
            if (type == ReturnType.EXCHANGE && item.exchangeVariantId() == null) {
                return false;
            }
            if (type == ReturnType.RETURN && item.exchangeVariantId() != null) {
                return false;
            }
        }
        return true;
    }

    /** Another active variant of the same product, with room for the quantity. */
    private void checkExchange(List<ReturnViews.LineRequest> items, Map<UUID, OrderLine> bought) {
        Map<UUID, VariantOffer> offers = variants.offers(items.stream()
            .map(ReturnViews.LineRequest::exchangeVariantId).distinct().toList());
        Map<UUID, Integer> wanted = new LinkedHashMap<>();
        for (ReturnViews.LineRequest item : items) {
            wanted.merge(item.exchangeVariantId(), item.quantity(), Integer::sum);
        }
        for (ReturnViews.LineRequest item : items) {
            OrderLine line = bought.get(item.orderItemId());
            VariantOffer offer = offers.get(item.exchangeVariantId());
            if (offer == null || !offer.productId().equals(line.productId())
                    || offer.variantId().equals(line.variantId()) || !offer.purchasable()
                    || !offer.hasStockFor(wanted.get(item.exchangeVariantId()))) {
                throw new ApiException(HttpStatus.CONFLICT, ErrorCode.EXCHANGE_VARIANT_UNAVAILABLE,
                    "The exchange variant is not another size or colour of the product in stock");
            }
        }
    }

    private static String ttn(String ttn) {
        String clean = ttn == null ? "" : ttn.replaceAll("\\s", "");
        if (!clean.matches("[0-9]{14}")) {
            throw new ApiException(HttpStatus.BAD_REQUEST, ErrorCode.TTN_INVALID, "The TTN is 14 digits",
                Map.of("ttn", ErrorCode.TTN_INVALID));
        }
        return clean;
    }

    private static String clean(String text) {
        if (text == null) {
            return null;
        }
        String stripped = text.strip();
        return stripped.isEmpty() ? null : stripped;
    }

    private static String requiredText(String text, String field) {
        String value = clean(text);
        if (value == null || value.length() > MAX_COMMENT) {
            throw new ApiException(HttpStatus.BAD_REQUEST, ErrorCode.RETURN_INVALID,
                field + " is 1 to " + MAX_COMMENT + " characters", Map.of(field, ErrorCode.RETURN_INVALID));
        }
        return value;
    }

    private static String optionalText(String text, String field) {
        String value = clean(text);
        if (value != null && value.length() > MAX_COMMENT) {
            throw new ApiException(HttpStatus.BAD_REQUEST, ErrorCode.RETURN_INVALID,
                field + " is at most " + MAX_COMMENT + " characters", Map.of(field, ErrorCode.RETURN_INVALID));
        }
        return value;
    }

    private static java.sql.Timestamp now() {
        return java.sql.Timestamp.from(Instant.now());
    }

    private static ApiException notFound() {
        return new ApiException(HttpStatus.NOT_FOUND, ErrorCode.NOT_FOUND, "No such return request");
    }

    private static ApiException invalidState() {
        return new ApiException(HttpStatus.CONFLICT, ErrorCode.INVALID_STATE,
            "The return request is not in a state that allows this");
    }
}
