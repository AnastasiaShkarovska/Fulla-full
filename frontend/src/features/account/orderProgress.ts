import type { BrandOrderStatus, OrderSummary } from "../../api/types";
import { orderStatusTexts } from "../../shared/messages";

/** How far a brand's part has gone: Оформлено (1) · Відправлено (2) · Отримано (3). */
const STEP: Record<Exclude<BrandOrderStatus, "CANCELLED">, number> = {
  NEW: 1,
  CONFIRMED: 1,
  SHIPPED: 2,
  DELIVERED: 3,
};

/**
 * The steps done of an order's three: of the brand that is the furthest behind, so «Отримано»
 * is said only when everything came. 0 = every part is cancelled: no progress to show.
 */
export function orderStep(order: OrderSummary): number {
  const steps = order.brands.flatMap(({ status }) =>
    status === "CANCELLED" ? [] : [STEP[status]],
  );
  if (steps.length > 0) return Math.min(...steps);
  return order.brands.length === 0 ? 1 : 0;
}

/**
 * The status of an order for one line: its brands' status when they agree («Відправлено»),
 * else each brand's, in order («Відправлено · Підтверджено»).
 */
export function orderStatus(order: OrderSummary): string {
  const statuses = [...new Set(order.brands.map((brand) => brand.status))];
  if (statuses.length === 0) {
    return orderStatusTexts.payment[order.paymentStatus];
  }
  return statuses.map((status) => orderStatusTexts.brand[status]).join(" · ");
}
