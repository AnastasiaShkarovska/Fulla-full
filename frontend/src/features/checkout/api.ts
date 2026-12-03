import { apiGet, apiPost } from "../../api/client";
import type {
  Found,
  NpCity,
  NpWarehouse,
  OrderDetails,
  PaymentRedirect,
  PlaceOrderRequest,
  PlacedOrder,
} from "../../api/types";

/** Checkout endpoints (ADR-0029). */

export function searchCities(q: string): Promise<Found<NpCity>> {
  return apiGet<Found<NpCity>>(
    `/api/delivery/cities?${new URLSearchParams({ q }).toString()}`,
  );
}

export function searchWarehouses(
  cityRef: string,
  type: "WAREHOUSE" | "POSTOMAT",
  q: string,
): Promise<Found<NpWarehouse>> {
  return apiGet<Found<NpWarehouse>>(
    `/api/delivery/warehouses?${new URLSearchParams({ cityRef, type, q }).toString()}`,
  );
}

export function placeOrder(body: PlaceOrderRequest): Promise<PlacedOrder> {
  return apiPost<PlacedOrder>("/api/checkout/orders", body);
}

export function getCheckoutOrder(number: string): Promise<OrderDetails> {
  return apiGet<OrderDetails>(
    `/api/checkout/orders/${encodeURIComponent(number)}`,
  );
}

export function retryPayment(number: string): Promise<PaymentRedirect> {
  return apiPost<PaymentRedirect>(
    `/api/checkout/orders/${encodeURIComponent(number)}/pay`,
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
