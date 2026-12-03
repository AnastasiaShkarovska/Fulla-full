package ua.fulla.payments;

/** What a provider callback means for the payment (ADR-0029). */
public enum PaymentOutcome {
    /** Still in progress (3-D Secure, processing): nothing changes. */
    PENDING,
    PAID,
    FAILED,
    /** The money went back to the buyer (a refund in the provider's cabinet). */
    REFUNDED
}
