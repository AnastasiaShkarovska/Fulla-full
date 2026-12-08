package ua.fulla.orders;

import java.time.Instant;
import ua.fulla.orders.OrderValues.DeliveryMethod;

/**
 * A buyer's saved «Дані для доставки» (buyer_delivery_profile), as GET and PUT
 * /api/me/delivery-profile answer it. The delivery method is UPPER_CASE in JSON.
 */
record DeliveryProfile(
        String firstName,
        String lastName,
        String phone,
        DeliveryMethod deliveryMethod,
        String cityRef,
        String cityName,
        String warehouseRef,
        String warehouseName,
        String address,
        Instant updatedAt) {

    /** The profile to save: checked and normalized by {@link DeliveryProfileForm#validate}. */
    record Values(String firstName, String lastName, String phone, DeliveryMethod deliveryMethod, String cityRef,
            String cityName, String warehouseRef, String warehouseName, String address) {}
}
