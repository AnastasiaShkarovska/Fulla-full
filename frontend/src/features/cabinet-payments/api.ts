import { apiGet, apiPost, apiPut } from "../../api/client";
import type {
  BrandStats,
  PaymentSettings,
  PaymentSettingsRequest,
} from "../../api/types";

/** «Оплата» and «Статистика» of the brand cabinet (ADR-0033). */

export const paymentSettingsKey = ["brand-payment-settings"] as const;
export const brandStatsKey = ["brand-stats"] as const;

export function getPaymentSettings(): Promise<PaymentSettings> {
  return apiGet<PaymentSettings>("/api/brand/payment-settings");
}

export function putPaymentSettings(
  body: PaymentSettingsRequest,
): Promise<PaymentSettings> {
  return apiPut<PaymentSettings>("/api/brand/payment-settings", body);
}

export function verifyPaymentKeys(): Promise<PaymentSettings> {
  return apiPost<PaymentSettings>("/api/brand/payment-settings/verify");
}

export function getBrandStats(): Promise<BrandStats> {
  return apiGet<BrandStats>("/api/brand/stats");
}
