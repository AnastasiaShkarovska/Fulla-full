import { useQuery } from "@tanstack/react-query";
import { Link, useParams } from "react-router";
import { accountPath } from "../../shared/accountTabs";
import { useAppConfig } from "../../shared/appConfig";
import {
  formatOrderDate,
  OrderDetailsView,
} from "../../shared/cart/OrderDetailsView";
import styles from "../../shared/cart/shop.module.css";
import { errorMessage } from "../../shared/errors";
import { useDocumentTitle } from "../../shared/documentTitle";
import {
  myOrdersTexts as t,
  orderStatusTexts,
  returnsTexts,
} from "../../shared/messages";
import type { EligibleReturnOrder } from "../../api/types";
import { ReturnIcon } from "../../shared/icons";
import { eligibleReturnsKey, getEligibleReturnOrders } from "../returns/api";
import { returnFormPath } from "../returns/ReturnsPage";
import returnStyles from "../returns/Returns.module.css";
import { NotFoundPage } from "../../shared/NotFoundPage";
import { formatPrice } from "../../shared/price";
import { getMyOrder, getMyOrders } from "./api";
import { orderPurchases } from "../../shared/reviews/reviewLogic";
import { getReviewable, reviewableKey } from "../../shared/reviews/reviewsApi";
import rows from "./MyOrders.module.css";
import {
  PurchaseReviewsView,
  ReviewPromptView,
  usePurchaseReview,
} from "./OrderReviews";

/** «Замовлення» of the cabinet (/account?tab=orders): the orders, newest first (ADR-0029). */
export function MyOrdersPanel() {
  const config = useAppConfig();
  const enabled = config.data?.checkoutEnabled === true;
  const orders = useQuery({
    queryKey: ["my-orders"],
    queryFn: getMyOrders,
    enabled,
  });
  // «Повернути або обміняти» (ADR-0034): beside each order with a brand part that still fits.
  const eligible = useQuery({
    queryKey: eligibleReturnsKey,
    queryFn: getEligibleReturnOrders,
    enabled,
  });
  // Reviews only from a received purchase: «Залишити відгук» beside each received line.
  const reviewable = useQuery({
    queryKey: reviewableKey,
    queryFn: getReviewable,
    enabled,
  });
  const review = usePurchaseReview();
  if (config.isPending) return <p role="status">{t.loading}</p>;
  // Checkout is off: nobody has orders on the platform.
  if (!enabled) return <OrdersEmpty />;
  if (orders.isError) return <p role="alert">{errorMessage(orders.error)}</p>;
  if (orders.data === undefined) return <p role="status">{t.loading}</p>;
  if (orders.data.length === 0) return <OrdersEmpty />;
  return (
    <div className={rows.panel}>
      <ReviewPromptView toReview={reviewable.data?.toReview ?? []} />
      <ul className={rows.list}>
        {orders.data.map((order) => (
          <li key={order.number} className={rows.item}>
            <div className={rows.line}>
              <Link
                className={rows.number}
                to={`/account/orders/${encodeURIComponent(order.number)}`}
              >
                {t.order(order.number)}
              </Link>
              <strong className={rows.total}>
                {formatPrice(order.totalUah)}
              </strong>
            </div>
            <p className={rows.meta}>
              {t.from(formatOrderDate(order.createdAt))} ·{" "}
              {t.items(order.itemCount)} ·{" "}
              {orderStatusTexts.payment[order.paymentStatus]}
            </p>
            <p className={rows.meta}>
              {order.brands
                .map(
                  (b) => `${b.brandName}: ${orderStatusTexts.brand[b.status]}`,
                )
                .join(" · ")}
            </p>
            <ReturnLinks
              parts={(eligible.data ?? []).filter(
                (part) => part.orderNumber === order.number,
              )}
            />
            <PurchaseReviewsView
              items={orderPurchases(order.number, reviewable.data ?? null)}
              onOpen={review.open}
            />
          </li>
        ))}
      </ul>
      {review.dialog}
    </div>
  );
}

/** «Ще жодного замовлення» and «До стрічки →». */
export function OrdersEmpty() {
  return (
    <div className={rows.empty}>
      <p className={rows.emptyText}>{t.empty}</p>
      <Link to="/feed" className={rows.action}>
        {t.toFeed}
        <span aria-hidden="true"> →</span>
      </Link>
    </div>
  );
}

/** /account/orders/:number: one order with each brand's status and tracking. */
export function MyOrderPage() {
  const { number = "" } = useParams();
  useDocumentTitle(`${t.order(number)} — FULLA`);
  const config = useAppConfig();
  const enabled = config.data?.checkoutEnabled === true;
  const order = useQuery({
    queryKey: ["my-orders", number],
    queryFn: () => getMyOrder(number),
    enabled,
    retry: false,
  });
  if (config.isPending) return <p role="status">{t.loading}</p>;
  if (!enabled || order.isError) return <NotFoundPage />;
  return (
    <section className={styles.page} aria-labelledby="my-order-title">
      <Link className={styles.link} to={accountPath("orders")}>
        ← {t.back}
      </Link>
      <h1 id="my-order-title" className={styles.title}>
        {t.order(number)}
      </h1>
      {order.data === undefined ? (
        <p role="status">{t.loading}</p>
      ) : (
        <>
          <p className={styles.muted}>
            {t.from(formatOrderDate(order.data.createdAt))}
          </p>
          <OrderDetailsView order={order.data} canPay />
        </>
      )}
    </section>
  );
}

/**
 * «Повернути або обміняти» under an order: one link per brand part that can still get a request,
 * straight to its form on /returns (with the brand's name when the order has several).
 */
export function ReturnLinks({ parts }: { parts: EligibleReturnOrder[] }) {
  if (parts.length === 0) return null;
  return (
    <p className={returnStyles.actions}>
      {parts.map((part) => (
        <Link
          key={part.brandOrderId}
          to={returnFormPath(part.brandOrderId)}
          className={returnStyles.secondary}
        >
          <ReturnIcon className={returnStyles.icon} />
          {parts.length > 1
            ? returnsTexts.orderActionOf(part.brandName)
            : returnsTexts.orderAction}
        </Link>
      ))}
    </p>
  );
}
