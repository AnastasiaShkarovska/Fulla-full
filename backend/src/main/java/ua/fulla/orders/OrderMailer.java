package ua.fulla.orders;

/**
 * The letters of an order (ADR-0029). The only implementation for now,
 * {@link LoggingOrderMailer}, writes them to the backend log; real mail (SMTP, a mail service)
 * is a second implementation and needs an approved dependency. Must never throw.
 */
interface OrderMailer {

    /** To the buyer: the order is placed (cash on delivery) or paid (card). */
    void orderConfirmed(OrderViews.OrderDetails order);

    /** To a brand: a new order to confirm. */
    void newBrandOrder(String brandEmail, String orderNumber, OrderViews.BrandOrderView brandOrder);

    /** To the buyer: a brand sent its parcel, with the waybill. */
    void shipped(String buyerEmail, String orderNumber, String brandName, String ttn, String trackingUrl);

    /** To the buyer: a brand cancelled its part of the order. */
    void cancelled(String buyerEmail, String orderNumber, String brandName, String reason);
}
