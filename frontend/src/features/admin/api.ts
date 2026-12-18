import { apiGet, apiPost } from "../../api/client";
import type {
  AdminLoginRequest,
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
