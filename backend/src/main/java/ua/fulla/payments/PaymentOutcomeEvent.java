package ua.fulla.payments;

import java.util.UUID;

/**
 * Published (synchronously, in the callback's transaction) when a payment of an order changed
 * its status. The orders feature listens to it, so payments never depends on orders.
 */
public record PaymentOutcomeEvent(UUID orderId, UUID paymentId, PaymentOutcome outcome) {}
