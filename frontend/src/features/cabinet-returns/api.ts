import { apiGet, apiPost, apiPut } from "../../api/client";
import type {
  ReturnDetails,
  ReturnSettings,
  ReturnSettingsRequest,
  ReturnStatus,
  ReturnSummary,
} from "../../api/types";

/** The brand's returns (ADR-0034, api.md §2.6): /api/cabinet/returns. */

export const brandReturnsKey = ["brand-returns"] as const;
export const returnSettingsKey = ["brand-returns", "settings"] as const;

export function getBrandReturns(
  status: ReturnStatus | null = null,
): Promise<ReturnSummary[]> {
  return apiGet<ReturnSummary[]>(
    status === null
      ? "/api/cabinet/returns"
      : `/api/cabinet/returns?${new URLSearchParams({ status }).toString()}`,
  );
}

export function getBrandReturn(id: string): Promise<ReturnDetails> {
  return apiGet<ReturnDetails>(
    `/api/cabinet/returns/${encodeURIComponent(id)}`,
  );
}

export type BrandReturnAction =
  | { kind: "approve" }
  | { kind: "reject"; reason: string }
  | { kind: "receive" }
  | { kind: "retry-refund" }
  | { kind: "mark-refunded" }
  | { kind: "ship-exchange"; ttn: string };

export function actOnBrandReturn(
  id: string,
  action: BrandReturnAction,
): Promise<ReturnDetails> {
  const path = `/api/cabinet/returns/${encodeURIComponent(id)}/${action.kind}`;
  switch (action.kind) {
    case "reject":
      return apiPost<ReturnDetails>(path, { reason: action.reason });
    case "ship-exchange":
      return apiPost<ReturnDetails>(path, { ttn: action.ttn });
    default:
      return apiPost<ReturnDetails>(path);
  }
}

export function getReturnSettings(): Promise<ReturnSettings> {
  return apiGet<ReturnSettings>("/api/cabinet/returns/settings");
}

export function putReturnSettings(
  body: ReturnSettingsRequest,
): Promise<ReturnSettings> {
  return apiPut<ReturnSettings>("/api/cabinet/returns/settings", body);
}
