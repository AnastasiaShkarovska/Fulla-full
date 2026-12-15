import type {
  BrandOrderView,
  OrderDetails,
  PaymentStatus,
} from "../../api/types";

/**
 * Paying an order of several brands (ADR-0033): each brand's part is paid separately into the
 * brand's own LiqPay. Pure rules, the tests call them.
 */

/** A part that still waits for its card payment. */
export function isPayable(part: BrandOrderView): boolean {
  return (
    part.status !== "CANCELLED" &&
    (part.paymentStatus === "PENDING" || part.paymentStatus === "FAILED")
  );
}

/** The part to pay next: the asked one if it can be paid, else the first unpaid one. */
export function nextPart(
  order: OrderDetails,
  asked: string | null,
): BrandOrderView | null {
  if (order.paymentMethod !== "CARD") return null;
  const wanted = order.brandOrders.find((bo) => bo.id === asked);
  if (wanted !== undefined && isPayable(wanted)) return wanted;
  return order.brandOrders.find(isPayable) ?? null;
}

/** «Оплата 2 з 3»: the part's place among the order's parts (1-based). */
export function stepOf(
  order: OrderDetails,
  part: BrandOrderView,
): { index: number; count: number } {
  return {
    index: order.brandOrders.findIndex((bo) => bo.id === part.id) + 1,
    count: order.brandOrders.length,
  };
}

export type ReturnStep =
  | { kind: "success" }
  | { kind: "next"; paid: string | null; failed: string | null }
  | { kind: "failed" }
  | { kind: "wait" };

/**
 * /checkout/return?order=&part= : where to go once the provider sent the buyer back.
 * - the whole order paid (or COD): «Дякуємо»;
 * - this part paid, others not yet: the screen between the payments;
 * - this part failed (or no answer in time): an order of one brand → «Оплата не пройшла»,
 *   of several → the screen between the payments with the failure;
 * - otherwise wait for the callback.
 */
export function returnStep(
  order: OrderDetails,
  part: string | null,
  timedOut: boolean,
): ReturnStep {
  if (order.paymentStatus === "PAID" || order.paymentStatus === "COD") {
    return { kind: "success" };
  }
  const own = order.brandOrders.find((bo) => bo.id === part);
  const status: PaymentStatus | undefined =
    own?.paymentStatus ?? order.paymentStatus;
  const several = order.brandOrders.length > 1;
  if (status === "PAID") {
    return { kind: "next", paid: own?.id ?? null, failed: null };
  }
  if (status === "FAILED" || timedOut) {
    return several
      ? { kind: "next", paid: null, failed: own?.id ?? null }
      : { kind: "failed" };
  }
  return { kind: "wait" };
}
