package ua.fulla.returns;

import java.util.Locale;

/**
 * The values of a return request (ADR-0034): UPPER_CASE in JSON, lower case in the database.
 */
final class ReturnValues {

    private ReturnValues() {}

    enum ReturnType { RETURN, EXCHANGE }

    enum Reason {
        WRONG_SIZE, DISLIKED, DEFECT, WRONG_ITEM, OTHER;

        /** «Брак» and «Прийшов не той товар»: a photo is required, and BRAND_IF_DEFECT makes the brand pay. */
        boolean brandsFault() {
            return this == DEFECT || this == WRONG_ITEM;
        }
    }

    enum Status {
        REQUESTED, APPROVED, REJECTED, DISPUTE, CANCELLED, SHIPPED_BACK, RECEIVED, REFUND_FAILED, REFUNDED,
        EXCHANGE_SHIPPED, CLOSED
    }

    /** Who pays the return shipping of one request (frozen when it is made). */
    enum Payer { BUYER, BRAND }

    /** The brand's rule (brand_return_settings). */
    enum PayerSetting {
        BUYER, BRAND, BRAND_IF_DEFECT;

        Payer payerFor(Reason reason) {
            return switch (this) {
                case BUYER -> Payer.BUYER;
                case BRAND -> Payer.BRAND;
                case BRAND_IF_DEFECT -> reason.brandsFault() ? Payer.BRAND : Payer.BUYER;
            };
        }
    }

    enum Actor { BUYER, BRAND, ADMIN, SYSTEM }

    /** What an administrator decides about a DISPUTE. */
    enum Decision { APPROVE, REJECT }

    static String db(Enum<?> value) {
        return value.name().toLowerCase(Locale.ROOT);
    }

    static <E extends Enum<E>> E fromDb(Class<E> type, String value) {
        return value == null ? null : Enum.valueOf(type, value.toUpperCase(Locale.ROOT));
    }

    /** A JSON value (any case) → the enum; null when missing or unknown. */
    static <E extends Enum<E>> E parse(Class<E> type, String value) {
        if (value == null || value.isBlank()) {
            return null;
        }
        try {
            return Enum.valueOf(type, value.strip().toUpperCase(Locale.ROOT));
        } catch (IllegalArgumentException e) {
            return null;
        }
    }
}
