package ua.fulla.bonus;

import com.fasterxml.jackson.annotation.JsonInclude;
import java.time.Instant;
import java.util.List;
import java.util.Locale;
import java.util.UUID;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * The buyer's bonus account («Знижки й акції»). Cashback: 3 % of what was actually paid for a
 * brand's part, when that part is delivered. Bonuses pay at most 30 % of an order (orders.Discounts).
 * When an order is cancelled (every brand's part) or refunded, its spent bonuses come back and its
 * cashback is taken back. Every write locks the buyer's row first.
 */
@Service
public class BonusService {

    public static final int CASHBACK_PERCENT = 3;

    private static final Logger log = LoggerFactory.getLogger(BonusService.class);

    enum Reason { CASHBACK, SPENT, REFUND }

    record HistoryItem(int amountUah, Reason reason, @JsonInclude(JsonInclude.Include.NON_NULL) String orderNumber,
            Instant createdAt) {}

    /** {@code GET /api/buyer/bonuses}. */
    record Account(int balanceUah, List<HistoryItem> history) {}

    private final BonusRepository repository;

    BonusService(BonusRepository repository) {
        this.repository = repository;
    }

    /** Locks the buyer's row for the rest of the transaction (an order that spends bonuses). */
    @Transactional
    public void lock(UUID buyerId) {
        repository.lockBuyer(buyerId);
    }

    /** The balance, never below 0 (a cashback taken back after it was spent leaves 0). */
    @Transactional(readOnly = true)
    public int balance(UUID buyerId) {
        return Math.max(0, repository.balance(buyerId));
    }

    @Transactional(readOnly = true)
    Account account(UUID buyerId) {
        return new Account(balance(buyerId), repository.history(buyerId).stream()
            .map(e -> new HistoryItem(e.amountUah(), Reason.valueOf(e.reason().toUpperCase(Locale.ROOT)),
                e.orderNumber(), e.createdAt()))
            .toList());
    }

    /** Pays {@code amountUah} of an order with bonuses (the caller holds the lock and checked the limit). */
    @Transactional
    public void spend(UUID buyerId, UUID orderId, int amountUah) {
        if (amountUah > 0) {
            repository.insert(buyerId, -amountUah, "spent", orderId, null);
        }
    }

    /**
     * 3 % cashback of {@code paidUah} (rounded down) for one brand's delivered part; once per part.
     * Returns the bonuses credited (0 when none).
     */
    @Transactional
    public int cashback(UUID buyerId, UUID orderId, UUID brandOrderId, int paidUah) {
        int amount = (int) ((long) paidUah * CASHBACK_PERCENT / 100);
        if (amount <= 0) {
            return 0;
        }
        repository.lockBuyer(buyerId);
        if (!repository.insertCashback(buyerId, amount, orderId, brandOrderId)) {
            return 0;
        }
        log.info("Cashback {} UAH for a delivered part of an order", amount);
        return amount;
    }

    /**
     * The order was cancelled or refunded: its spent bonuses come back (+REFUND) and its cashback
     * is taken back (−REFUND). Safe to call again: only what is still open is moved.
     */
    @Transactional
    public void orderCancelled(UUID buyerId, UUID orderId) {
        repository.lockBuyer(buyerId);
        int spent = -repository.sum(orderId, "spent", false);
        int returned = repository.sum(orderId, "refund", true);
        if (spent - returned > 0) {
            repository.insert(buyerId, spent - returned, "refund", orderId, null);
        }
        int cashback = repository.sum(orderId, "cashback", true);
        int takenBack = -repository.sum(orderId, "refund", false);
        if (cashback - takenBack > 0) {
            repository.insert(buyerId, -(cashback - takenBack), "refund", orderId, null);
        }
    }
}
