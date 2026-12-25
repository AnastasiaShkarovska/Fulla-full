import { apiGet, apiPost } from "../../api/client";
import type {
  AdminAdvertiseRequest,
  AdminLoginRequest,
  AdminRewards,
  RevokeRewardRequest,
  ResolveReturnRequest,
  ReturnDetails,
  ReturnStatus,
  ReturnSummary,
} from "../../api/types";

/** The administrator (ADR-0034): login and every return request (api.md §2.6). */

export const adminReturnsKey = ["admin-returns"] as const;

export function adminLogin(
  body: AdminLoginRequest,
): Promise<{ email: string }> {
  return apiPost<{ email: string }>("/api/admin/login", body);
}

export function adminLogout(): Promise<void> {
  return apiPost<void>("/api/admin/logout");
}

export function getAdminReturns(
  status: ReturnStatus | null,
): Promise<ReturnSummary[]> {
  return apiGet<ReturnSummary[]>(
    status === null
      ? "/api/admin/returns"
      : `/api/admin/returns?${new URLSearchParams({ status }).toString()}`,
  );
}

export function getAdminReturn(id: string): Promise<ReturnDetails> {
  return apiGet<ReturnDetails>(`/api/admin/returns/${encodeURIComponent(id)}`);
}

export function resolveReturn(
  id: string,
  body: ResolveReturnRequest,
): Promise<ReturnDetails> {
  return apiPost<ReturnDetails>(
    `/api/admin/returns/${encodeURIComponent(id)}/resolve`,
    body,
  );
}

/** ADR-0037: every brand's rewards, the current «Бренд тижня»; a manual removal. */
export const adminRewardsKey = ["admin-rewards"] as const;

export function getAdminRewards(): Promise<AdminRewards> {
  return apiGet<AdminRewards>("/api/admin/rewards");
}

export function revokeReward(
  brandId: string,
  body: RevokeRewardRequest,
): Promise<AdminRewards> {
  return apiPost<AdminRewards>(
    `/api/admin/rewards/${encodeURIComponent(brandId)}/revoke`,
    body,
  );
}

/** «Заявки на рекламу» (api.md §2.10). */
export function getAdvertiseRequests(): Promise<AdminAdvertiseRequest[]> {
  return apiGet<AdminAdvertiseRequest[]>("/api/admin/advertise-requests");
}
