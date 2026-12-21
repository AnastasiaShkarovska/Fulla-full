import { Link } from "react-router";
import { OrderItemMeasurements } from "../tailoring/OrderItemMeasurements";
import type { OrderDetails } from "../../api/types";
import {
  myOrdersTexts as t,
  orderStatusTexts,
  paymentTexts,
} from "../messages";
import { formatPrice } from "../price";
import { sizeName } from "./cartView";
import styles from "./shop.module.css";
import { APP_LOCALE } from "../locale";

/** «12.12.2026» in Kyiv time. */
export function formatOrderDate(iso: string): string {
  return new Date(iso).toLocaleDateString(APP_LOCALE, {
    timeZone: "Europe/Kyiv",
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
  });
}

/**
 * One order for its buyer (ADR-0029): the /checkout/success page and «Мої замовлення». Each
 * brand's part with its own status and, once sent, the Nova Poshta waybill with tracking.
 * The tracking link is an outbound link to the carrier, not to a brand: no UTM.
 */
export function OrderDetailsView({
  order,
  canPay = false,
}: {
  order: OrderDetails;
  /** ADR-0033: «Оплатити» on each unpaid brand's part (the buyer's own pages). */
  canPay?: boolean;
}) {
  const several = order.brandOrders.length > 1;
  return (
    <div className={styles.list}>
      <div className={styles.panel}>
        <p className={styles.row}>
          <span>{t.total}</span>
          <strong>{formatPrice(order.totalUah)}</strong>
        </p>
        <p className={styles.row}>
          <span>{t.payment}</span>
          <span>{orderStatusTexts.payment[order.paymentStatus]}</span>
        </p>
        <p className={styles.row}>
          <span>{t.delivery}</span>
          <span>
            {orderStatusTexts.delivery[order.delivery.method]}:{" "}
            {order.delivery.cityName},{" "}
            {order.delivery.warehouseName ?? order.delivery.address}
          </span>
        </p>
        <p className={styles.row}>
          <span>{t.recipient}</span>
          <span>
            {order.contact.firstName} {order.contact.lastName},{" "}
            {order.contact.phone}
          </span>
        </p>
      </div>
      {order.brandOrders.map((bo) => (
        <section key={bo.id} className={styles.panel} aria-label={bo.brandName}>
          <div className={styles.panelHead}>
            <h2 className={styles.subtitle}>{bo.brandName}</h2>
            <span
              className={`${styles.badge} ${bo.status === "CANCELLED" ? styles.badgeBad : ""}`}
            >
              {orderStatusTexts.brand[bo.status]}
            </span>
          </div>
          {bo.cancelReason !== undefined && (
            <p className={styles.problem}>{t.cancelReason(bo.cancelReason)}</p>
          )}
          {several && bo.paymentStatus !== undefined && (
            <p className={styles.row}>
              <span>
                {t.payment}: {orderStatusTexts.payment[bo.paymentStatus]}
                {bo.amountUah !== undefined &&
                  ` · ${formatPrice(bo.amountUah)}`}
              </span>
              {canPay &&
                order.paymentMethod === "CARD" &&
                bo.status !== "CANCELLED" &&
                (bo.paymentStatus === "PENDING" ||
                  bo.paymentStatus === "FAILED") && (
                  <Link
                    className={styles.link}
                    to={`/checkout/pay?order=${encodeURIComponent(order.number)}&part=${encodeURIComponent(bo.id)}`}
                  >
                    {paymentTexts.payPart}
                  </Link>
                )}
            </p>
          )}
          {bo.ttn !== undefined && (
            <p className={styles.row}>
              <span>
                {t.ttn}: {bo.ttn}
              </span>
              {bo.trackingUrl !== undefined && (
                <a
                  className={styles.link}
                  href={bo.trackingUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                >
                  {t.track}
                </a>
              )}
            </p>
          )}
          <ul className={styles.list}>
            {bo.items.map((item) => (
              <li
                key={`${item.productId}-${item.size}-${item.color ?? ""}`}
                className={styles.line}
              >
                {item.photoUrl ? (
                  <img
                    className={styles.photo}
                    src={item.photoUrl}
                    alt=""
                    loading="lazy"
                    referrerPolicy="no-referrer"
                  />
                ) : (
                  <div className={styles.photo} aria-hidden="true" />
                )}
                <div className={styles.lineBody}>
                  <p className={styles.lineName}>{item.name}</p>
                  <p className={styles.muted}>
                    {sizeName(item.size)}
                    {item.color ? ` · ${item.color}` : ""} × {item.quantity}
                  </p>
                  <OrderItemMeasurements item={item} />
                  <p className={styles.price}>
                    {formatPrice(item.priceUah * item.quantity)}
                  </p>
                </div>
              </li>
            ))}
          </ul>
        </section>
      ))}
    </div>
  );
}
