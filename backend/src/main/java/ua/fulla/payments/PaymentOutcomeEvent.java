package ua.fulla.payments;

import java.util.UUID;

/**
 * Published (synchronously, in the callback's transaction) when the payment of one brand order
 * changed its status (ADR-0033). The orders feature listens to it, so payments never depends on
 * orders. {@code amountUah}: what the provider says was paid (checked against the payment already).
 */
public record PaymentOutcomeEvent(UUID orderId, UUID brandOrderId, UUID paymentId, PaymentOutcome outcome,
        int amountUah) {}
