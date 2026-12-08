package ua.fulla.orders;

import java.util.LinkedHashMap;
import java.util.Map;
import ua.fulla.common.ErrorCode;

/**
 * PUT /api/me/delivery-profile: «Дані для доставки» of /account, fields in form order. The
 * recipient and delivery rules of /checkout ({@link CheckoutForm#checkRecipient},
 * {@link CheckoutForm#checkDelivery}); no email, it is the account's.
 */
record DeliveryProfileForm(
        String firstName,
        String lastName,
        String phone,
        String deliveryMethod,
        String cityRef,
        String cityName,
        String warehouseRef,
        String warehouseName,
        String address) {

    /** A valid, normalized profile: 400 with every failing field otherwise. */
    DeliveryProfile.Values validate() {
        Map<String, ErrorCode> fields = new LinkedHashMap<>();
        CheckoutForm.Recipient recipient = CheckoutForm.checkRecipient(firstName, lastName, phone, fields);
        CheckoutForm.Delivery delivery = CheckoutForm.checkDelivery(deliveryMethod, cityRef, cityName,
            warehouseRef, warehouseName, address, fields);
        CheckoutForm.throwIfAny(fields);
        return new DeliveryProfile.Values(recipient.firstName(), recipient.lastName(), recipient.phone(),
            delivery.method(), delivery.cityRef(), delivery.cityName(), delivery.warehouseRef(),
            delivery.warehouseName(), delivery.address());
    }
}
