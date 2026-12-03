package ua.fulla.orders;

import java.util.Locale;

/** The enums of orders (ADR-0029): UPPER_CASE in JSON, lower case in the database. */
final class OrderValues {

    private OrderValues() {}

    enum DeliveryMethod { NP_WAREHOUSE, NP_POSTOMAT, NP_COURIER }

    enum PaymentMethod { CARD, COD }

    /** COD = «накладений платіж»: paid to the carrier on delivery. */
    enum PaymentStatus { PENDING, PAID, FAILED, REFUNDED, COD }

    /** NEW → CONFIRMED → SHIPPED (with ТТН) → DELIVERED; NEW / CONFIRMED → CANCELLED. */
    enum BrandOrderStatus { NEW, CONFIRMED, SHIPPED, DELIVERED, CANCELLED }

    static String db(Enum<?> value) {
        return value.name().toLowerCase(Locale.ROOT);
    }

    static <E extends Enum<E>> E fromDb(Class<E> type, String value) {
        return Enum.valueOf(type, value.toUpperCase(Locale.ROOT));
    }
}
