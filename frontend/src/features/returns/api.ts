import { apiGet, apiPost, apiUpload } from "../../api/client";
import type {
  CreateReturnRequest,
  EligibleReturnOrder,
  ReturnDetails,
  ReturnOptions,
  ReturnSummary,
} from "../../api/types";

/** Returns and exchanges of the buyer (ADR-0034, api.md §2.6). */

export const returnsKey = ["returns"] as const;
export const eligibleReturnsKey = ["returns", "eligible"] as const;

export function getMyReturns(): Promise<ReturnSummary[]> {
  return apiGet<ReturnSummary[]>("/api/returns");
}

export function getEligibleReturnOrders(): Promise<EligibleReturnOrder[]> {
  return apiGet<EligibleReturnOrder[]>("/api/returns/eligible");
}

export function getReturnOptions(brandOrderId: string): Promise<ReturnOptions> {
  return apiGet<ReturnOptions>(
    `/api/returns/options?${new URLSearchParams({ brandOrderId }).toString()}`,
  );
}

export function getReturn(id: string): Promise<ReturnDetails> {
  return apiGet<ReturnDetails>(`/api/returns/${encodeURIComponent(id)}`);
}

/** multipart/form-data: the part `request` (JSON) and up to 3 parts `photos`. */
export function createReturn(
  request: CreateReturnRequest,
  photos: readonly File[],
): Promise<ReturnDetails> {
  const form = new FormData();
  form.append(
    "request",
    new Blob([JSON.stringify(request)], { type: "application/json" }),
  );
  for (const photo of photos) form.append("photos", photo);
  return apiUpload<ReturnDetails>("/api/returns", form);
}

export type BuyerReturnAction =
  | { kind: "cancel" }
  | { kind: "ship-back"; ttn: string }
  | { kind: "dispute"; comment: string };

export function actOnReturn(
  id: string,
  action: BuyerReturnAction,
): Promise<ReturnDetails> {
  const path = `/api/returns/${encodeURIComponent(id)}/${action.kind}`;
  switch (action.kind) {
    case "cancel":
      return apiPost<ReturnDetails>(path);
    case "ship-back":
      return apiPost<ReturnDetails>(path, { ttn: action.ttn });
    case "dispute":
      return apiPost<ReturnDetails>(
        path,
        action.comment.trim() === "" ? {} : { comment: action.comment.trim() },
      );
  }
}
