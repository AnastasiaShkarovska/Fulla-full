package ua.fulla.orders;

import java.util.LinkedHashMap;
import java.util.Locale;
import java.util.Map;
import org.springframework.http.HttpStatus;
import ua.fulla.common.ApiException;
import ua.fulla.common.ErrorCode;
import ua.fulla.orders.OrderValues.DeliveryMethod;
import ua.fulla.orders.OrderValues.PaymentMethod;

/**
 * The /checkout form (ADR-0029), fields in form order: Контакти → Доставка → Оплата →
 * Підтвердження. {@link #validate} normalizes it (the phone to +380XXXXXXXXX) and answers 400
 * with every failing field and the first one as the code, like Bean Validation does.
 * The same rules are in frontend/src/features/checkout/checkoutForm.ts.
 */
record CheckoutForm(
        String firstName,
        String lastName,
        String phone,
        String email,
        String deliveryMethod,
        String cityRef,
        String cityName,
        String warehouseRef,
        String warehouseName,
        String address,
        String paymentMethod,
        Integer expectedTotalUah,
        Boolean acceptTerms,
        /** «Промокод»: optional, any case («fulla10» = FULLA10); checked by OrderService. */
        String promoCode,
        /** «Списати бонуси»: optional, false when left out. */
        Boolean useBonuses) {

    /** The form without a promo code and bonuses. */
    CheckoutForm(String firstName, String lastName, String phone, String email, String deliveryMethod,
            String cityRef, String cityName, String warehouseRef, String warehouseName, String address,
            String paymentMethod, Integer expectedTotalUah, Boolean acceptTerms) {
        this(firstName, lastName, phone, email, deliveryMethod, cityRef, cityName, warehouseRef, warehouseName,
            address, paymentMethod, expectedTotalUah, acceptTerms, null, null);
    }

    private static final String NAME = "^[\\p{L}][\\p{L}'’ -]{0,49}$";
    private static final String EMAIL = "^[^@\\s]+@[^@\\s]+\\.[^@\\s]+$";
    private static final String REF = "^[A-Za-z0-9-]{1,64}$";

    /** A valid, normalized form. */
    record Valid(String firstName, String lastName, String phone, String email, DeliveryMethod deliveryMethod,
            String cityRef, String cityName, String warehouseRef, String warehouseName, String address,
            PaymentMethod paymentMethod, int expectedTotalUah, String promoCode, boolean useBonuses) {}

    /** «fulla10 » → FULLA10; blank → null. */
    static String normalizePromo(String code) {
        String clean = trim(code);
        return clean == null ? null : clean.toUpperCase(Locale.ROOT);
    }

    /**
     * «+380 67 123 45 67», «067-123-45-67», «380671234567», «671234567» → +380671234567;
     * anything else → null.
     */
    static String normalizePhone(String raw) {
        if (raw == null) {
            return null;
        }
        String digits = raw.replaceAll("[\\s()\\-]", "");
        if (digits.startsWith("+")) {
            digits = digits.substring(1);
        }
        if (!digits.matches("\\d+")) {
            return null;
        }
        if (digits.length() == 12 && digits.startsWith("380")) {
            return "+" + digits;
        }
        if (digits.length() == 10 && digits.startsWith("0")) {
            return "+38" + digits;
        }
        if (digits.length() == 9 && !digits.startsWith("0")) {
            return "+380" + digits;
        }
        return null;
    }

    /** The recipient as checked: trimmed names and the phone as +380XXXXXXXXX (null if invalid). */
    record Recipient(String firstName, String lastName, String phone) {}

    /** The delivery as checked: only the fields of the chosen method stay, the others are null. */
    record Delivery(DeliveryMethod method, String cityRef, String cityName, String warehouseRef,
            String warehouseName, String address) {}

    /**
     * Name, surname and phone: failing fields go into {@code fields} in form order. Shared with
     * «Дані для доставки» ({@link DeliveryProfileForm}).
     */
    static Recipient checkRecipient(String firstName, String lastName, String phone, Map<String, ErrorCode> fields) {
        String first = trim(firstName);
        String last = trim(lastName);
        if (first == null || !first.matches(NAME)) {
            fields.put("firstName", ErrorCode.CHECKOUT_NAME_INVALID);
        }
        if (last == null || !last.matches(NAME)) {
            fields.put("lastName", ErrorCode.CHECKOUT_NAME_INVALID);
        }
        String normalizedPhone = normalizePhone(phone);
        if (normalizedPhone == null) {
            fields.put("phone", ErrorCode.CHECKOUT_PHONE_INVALID);
        }
        return new Recipient(first, last, normalizedPhone);
    }

    /**
     * The method, the city and a warehouse / postomat, or an address for the courier. Shared with
     * «Дані для доставки» ({@link DeliveryProfileForm}).
     */
    static Delivery checkDelivery(String deliveryMethod, String cityRef, String cityName, String warehouseRef,
            String warehouseName, String address, Map<String, ErrorCode> fields) {
        DeliveryMethod method = parse(DeliveryMethod.class, deliveryMethod);
        if (method == null) {
            fields.put("deliveryMethod", ErrorCode.DELIVERY_INVALID);
        }
        String city = trim(cityName);
        if (trim(cityRef) == null || !trim(cityRef).matches(REF) || city == null || city.length() > 200) {
            fields.put("cityRef", ErrorCode.DELIVERY_INVALID);
        }
        String wRef = trim(warehouseRef);
        String wName = trim(warehouseName);
        String addr = trim(address);
        if (method == DeliveryMethod.NP_COURIER) {
            if (addr == null || addr.length() < 5 || addr.length() > 300) {
                fields.put("address", ErrorCode.DELIVERY_INVALID);
            }
            wRef = null;
            wName = null;
        } else if (method != null) {
            if (wRef == null || !wRef.matches(REF) || wName == null || wName.length() > 300) {
                fields.put("warehouseRef", ErrorCode.DELIVERY_INVALID);
            }
            addr = null;
        }
        return new Delivery(method, trim(cityRef), city, wRef, wName, addr);
    }

    /** 400 with every failing field and the first one as the code; nothing when all are fine. */
    static void throwIfAny(Map<String, ErrorCode> fields) {
        if (!fields.isEmpty()) {
            Map.Entry<String, ErrorCode> firstError = fields.entrySet().iterator().next();
            throw new ApiException(HttpStatus.BAD_REQUEST, firstError.getValue(),
                firstError.getKey() + " is invalid", fields);
        }
    }

    Valid validate() {
        Map<String, ErrorCode> fields = new LinkedHashMap<>();
        Recipient recipient = checkRecipient(firstName, lastName, phone, fields);
        String mail = trim(email) == null ? null : trim(email).toLowerCase(Locale.ROOT);
        if (mail == null || mail.length() > 254 || !mail.matches(EMAIL)) {
            fields.put("email", ErrorCode.CHECKOUT_EMAIL_INVALID);
        }
        Delivery delivery = checkDelivery(deliveryMethod, cityRef, cityName, warehouseRef, warehouseName, address,
            fields);
        PaymentMethod payment = parse(PaymentMethod.class, paymentMethod);
        if (payment == null) {
            fields.put("paymentMethod", ErrorCode.VALIDATION_FAILED);
        }
        if (expectedTotalUah == null || expectedTotalUah <= 0) {
            fields.put("expectedTotalUah", ErrorCode.VALIDATION_FAILED);
        }
        if (!Boolean.TRUE.equals(acceptTerms)) {
            fields.put("acceptTerms", ErrorCode.TERMS_NOT_ACCEPTED);
        }
        throwIfAny(fields);
        return new Valid(recipient.firstName(), recipient.lastName(), recipient.phone(), mail, delivery.method(),
            delivery.cityRef(), delivery.cityName(), delivery.warehouseRef(), delivery.warehouseName(),
            delivery.address(), payment, expectedTotalUah, normalizePromo(promoCode), Boolean.TRUE.equals(useBonuses));
    }

    private static String trim(String value) {
        if (value == null) {
            return null;
        }
        String stripped = value.strip();
        return stripped.isEmpty() ? null : stripped;
    }

    private static <E extends Enum<E>> E parse(Class<E> type, String value) {
        if (value == null) {
            return null;
        }
        try {
            return Enum.valueOf(type, value);
        } catch (IllegalArgumentException e) {
            return null;
        }
    }
}
