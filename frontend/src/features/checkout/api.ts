import { apiGet, apiPost } from "../../api/client";
import {
  deliveryProfileBody,
  type DeliveryValues,
} from "../../shared/delivery/deliveryForm";
import { putDeliveryProfile } from "../../shared/delivery/deliveryProfileApi";
import type {
  DeliveryProfile,
  DeliveryProfileRequest,
  OrderDetails,
  PayRequest,
  PaymentRedirect,
  PlaceOrderRequest,
  PlacedOrder,
} from "../../api/types";

/** Checkout endpoints (ADR-0029). */

export function placeOrder(body: PlaceOrderRequest): Promise<PlacedOrder> {
  return apiPost<PlacedOrder>("/api/checkout/orders", body);
}

/**
 * After a placed order with «Зберегти ці дані для наступних замовлень» on: the recipient and
 * delivery become «Дані для доставки». The order is placed already, so a failed save never
 * stops the way to the payment or the success page: null then (and when `enabled` is off).
 */
export async function saveDeliveryAfterOrder(
  values: DeliveryValues,
  enabled: boolean,
  put: (
    body: DeliveryProfileRequest,
  ) => Promise<DeliveryProfile> = putDeliveryProfile,
): Promise<DeliveryProfile | null> {
  if (!enabled) return null;
  try {
    return await put(deliveryProfileBody(values));
  } catch {
    return null;
  }
}

export function getCheckoutOrder(number: string): Promise<OrderDetails> {
  return apiGet<OrderDetails>(
    `/api/checkout/orders/${encodeURIComponent(number)}`,
  );
}

/**
 * Starts the card payment of one brand's part (ADR-0033): `brandOrderId`, or without it the next
 * unpaid part. Its 15-minute reservation starts again.
 */
export function retryPayment(
  number: string,
  brandOrderId?: string,
): Promise<PaymentRedirect> {
  const body: PayRequest = brandOrderId === undefined ? {} : { brandOrderId };
  return apiPost<PaymentRedirect>(
    `/api/checkout/orders/${encodeURIComponent(number)}/pay`,
    body,
  );
}

export function completeFakePayment(
  paymentId: string,
  success: boolean,
): Promise<void> {
  return apiPost<void>(
    `/api/payments/fake/${encodeURIComponent(paymentId)}/complete`,
    { success },
  );
}

/**
 * Sends the browser to the payment page: a same-site path through the router, another site
 * by GET, or a form POST (LiqPay Checkout takes `data` and `signature`).
 */
export function goToPayment(
  redirect: PaymentRedirect,
  navigate: (path: string) => void,
): void {
  if (redirect.method === "GET") {
    if (redirect.url.startsWith("/")) navigate(redirect.url);
    else window.location.assign(redirect.url);
    return;
  }
  const form = document.createElement("form");
  form.method = "POST";
  form.action = redirect.url;
  form.acceptCharset = "utf-8";
  for (const [name, value] of Object.entries(redirect.fields)) {
    const input = document.createElement("input");
    input.type = "hidden";
    input.name = name;
    input.value = value;
    form.appendChild(input);
  }
  document.body.appendChild(form);
  form.submit();
}
