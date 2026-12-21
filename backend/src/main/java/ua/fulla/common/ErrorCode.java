package ua.fulla.common;

/**
 * Error codes of the API contract (docs/architecture/api.md §3.2).
 * Must stay identical to the {@code ErrorCode} union in frontend/src/api/types.ts.
 */
public enum ErrorCode {
    VALIDATION_FAILED,
    EMAIL_TAKEN_OR_INVALID,
    LOGIN_INVALID,
    PASSWORD_TOO_SHORT,
    INVALID_CREDENTIALS,
    // Login: what exactly is wrong (ADR-0018), checked in this order
    EMAIL_NOT_FOUND,
    WRONG_PASSWORD,
    BRAND_NAME_MISMATCH,
    /** Buyer login (US-03), once POST /api/buyer/login exists. */
    NAME_MISMATCH,
    UNAUTHENTICATED,
    FORBIDDEN,
    NOT_FOUND,
    PROFILE_INVALID,
    CONSENT_LOCKED,
    PROFILE_INCOMPLETE,
    IMAGE_INVALID,
    CARD_INVALID_NAME,
    CARD_INVALID_PRICE_OR_PHOTO,
    CARD_INVALID_URL,
    /** «Стара ціна» is not above the price, or «Акція до» is not a date / has no old price. */
    CARD_INVALID_OLD_PRICE,
    CARD_NOT_EDITABLE,
    CONSENT_REQUIRED,
    PUBLISH_FIELDS_MISSING,
    INVALID_STATE,
    FAVORITES_LIMIT_REACHED,
    // Brand site import (ADR-0017)
    SITE_NOT_SET,
    SITE_VERIFICATION_FAILED,
    SITE_NOT_VERIFIED,
    SITE_UNREACHABLE,
    SITE_ROBOTS_DISALLOWED,
    NO_PRODUCTS_FOUND,
    /** ADR-0017 (2026-12-02): the brand feed is not a Google Merchant / Facebook XML feed (YML, CSV, HTML). */
    FEED_FORMAT_UNSUPPORTED,
    IMPORT_TOO_FREQUENT,
    IMPORT_FAILED,
    /** Publish of a card the brand's site no longer lists («Немає на сайті», ADR-0017). */
    PRODUCT_NOT_ON_SITE,
    /**
     * Brand CSV import (ADR-0017, addendum (3)): the upload is not a usable table — no file, over
     * 1 MB, not text, no header or product rows, more than 1000 rows.
     */
    CSV_INVALID,
    /**
     * Buyer password reset by code (api.md §2.3): the code is wrong, expired (15 min), already
     * used or replaced, or tried 5 times; also for an email without an account.
     */
    RESET_CODE_INVALID,
    // Checkout on the platform (ADR-0029), only while fulla.checkout.enabled
    /** The brand's list of sizes / stock / SKU is not valid (cabinet «Залишки»). */
    VARIANTS_INVALID,
    /** A cart item without a size (variantId). */
    SIZE_REQUIRED,
    /** Quantity below 1 or above 99. */
    QUANTITY_INVALID,
    /** More than the stock of the variant (in the cart or when the order is placed). */
    OUT_OF_STOCK,
    /** The product can't be bought on FULLA: unpublished, a demo-import brand, or a removed size. */
    PRODUCT_UNAVAILABLE,
    CART_EMPTY,
    /** The total the buyer saw is not the one from the database: the cart is shown again. */
    PRICE_CHANGED,
    CHECKOUT_NAME_INVALID,
    CHECKOUT_PHONE_INVALID,
    CHECKOUT_EMAIL_INVALID,
    DELIVERY_INVALID,
    TERMS_NOT_ACCEPTED,
    /** «Знижки й акції»: no such promo code (or it is switched off). */
    PROMO_NOT_FOUND,
    /** The code has not started, has ended, or was used up (max_uses). */
    PROMO_EXPIRED,
    /** The order's sum before the code is below the code's minimum. */
    PROMO_MIN_ORDER,
    /** A first-order-only code, and this buyer (browser, email) already has an order. */
    PROMO_ALREADY_USED,
    /** The 15 minutes of an order waiting for card payment are over: the stock is released. */
    RESERVATION_EXPIRED,
    /** A payment callback whose signature does not match (never processed). */
    PAYMENT_SIGNATURE_INVALID,
    // Payments to each brand's own LiqPay (ADR-0033)
    /** The brand can take neither cards (verified keys) nor COD: its cards can't go to the cart. */
    PAYMENT_NOT_CONFIGURED,
    /** A brand of the cart does not accept the chosen payment method. */
    PAYMENT_METHOD_UNAVAILABLE,
    /** «Оплата» in the cabinet: a key is missing or not in LiqPay's format. */
    PAYMENT_SETTINGS_INVALID,
    /** «Перевірити ключі»: LiqPay did not accept the keys. */
    PAYMENT_KEYS_INVALID,
    /** «ТТН»: 14 digits of a Nova Poshta waybill. */
    TTN_INVALID,
    CANCEL_REASON_REQUIRED,
    // FULLA+ and the virtual try-on (ADR-0030)
    /** The action needs an active FULLA+ subscription. */
    SUBSCRIPTION_REQUIRED,
    /** The try-on photo is uploaded only with the consent «Фото використовується лише для примірки…». */
    TRY_ON_CONSENT_REQUIRED,
    /** A try-on without the buyer's own photo. */
    TRY_ON_PHOTO_REQUIRED,
    /** The try-on provider failed or answered with something that is not an image. */
    TRY_ON_FAILED,
    /** No try-on model handles this kind of clothing (suits, homewear, other): no false picture. */
    TRY_ON_GARMENT_UNSUPPORTED,
    /** Product reviews: the text contains a word of the swear-word list (reviews/banned-words.txt). */
    REVIEW_TEXT_REJECTED,
    /** A review without a received purchase of the product (403): only buyers who got it may write one. */
    REVIEW_NOT_PURCHASED,
    // Returns and exchanges (ADR-0034)
    /** A field of the request is wrong (type, reason, comment, lines, photos, a reason to reject…): see {@code fields}. */
    RETURN_INVALID,
    /** «Брак» and «Прийшов не той товар» need at least one photo. */
    RETURN_PHOTO_REQUIRED,
    /** The brand order is not delivered, or its 14 days after delivery are over. */
    RETURN_WINDOW_CLOSED,
    /** More items than were bought and are not in another request already. */
    RETURN_QUANTITY_EXCEEDED,
    /** The exchange size or colour is not another variant of the same product, or is not in stock. */
    EXCHANGE_VARIANT_UNAVAILABLE,
    // «Пошиття під мірки» (2027-01-12)
    /**
     * The buyer's measurements: a required one is missing, a value is out of its range
     * (Measurements), an unknown key, or the comment is too long; {@code fields} names each one
     * ({@code measurements.chest}, {@code measurementComment}). Also measurements on an ordinary size.
     */
    MEASUREMENTS_INVALID,
    /** The brand's tailoring settings: surcharge, sewing days or the measurements to ask; see {@code fields}. */
    TAILORING_INVALID,
    TOO_MANY_REQUESTS,
    SERVICE_UNAVAILABLE
}
