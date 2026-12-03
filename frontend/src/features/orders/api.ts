import { apiGet, apiPost } from "../../api/client";
import type {
  BrandOrderDetails,
  BrandOrderList,
  OrderDetails,
  OrderSummary,
  SalesReport,
} from "../../api/types";

/** «Мої замовлення» and the cabinet's «Замовлення» (ADR-0029). */

export const brandOrdersKey = ["brand-orders"] as const;

export function getMyOrders(): Promise<OrderSummary[]> {
  return apiGet<OrderSummary[]>("/api/me/orders");
}

export function getMyOrder(number: string): Promise<OrderDetails> {
  return apiGet<OrderDetails>(`/api/me/orders/${encodeURIComponent(number)}`);
}

export function getBrandOrders(): Promise<BrandOrderList> {
  return apiGet<BrandOrderList>("/api/brand/orders");
}

export function getBrandOrder(id: string): Promise<BrandOrderDetails> {
  return apiGet<BrandOrderDetails>(
    `/api/brand/orders/${encodeURIComponent(id)}`,
  );
}

export type BrandOrderAction =
  | { kind: "confirm" }
  | { kind: "deliver" }
  | { kind: "cancel"; reason: string }
  | { kind: "ship"; ttn: string };

export function actOnBrandOrder(
  id: string,
  action: BrandOrderAction,
): Promise<BrandOrderDetails> {
  const path = `/api/brand/orders/${encodeURIComponent(id)}/${action.kind}`;
  if (action.kind === "cancel") return apiPost(path, { reason: action.reason });
  if (action.kind === "ship") return apiPost(path, { ttn: action.ttn });
  return apiPost(path);
}

export function getSalesReport(from: string, to: string): Promise<SalesReport> {
  return apiGet<SalesReport>(
    `/api/brand/orders/report?${new URLSearchParams({ from, to }).toString()}`,
  );
}

/** A TTN of Nova Poshta: 14 digits; spaces the brand typed are dropped. */
export function normalizeTtn(raw: string): string {
  return raw.replace(/\s+/g, "");
}

export function isValidTtn(ttn: string): boolean {
  return /^\d{14}$/.test(ttn);
}
