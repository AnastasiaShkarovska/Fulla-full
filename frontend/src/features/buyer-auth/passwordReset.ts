import { useMutation, useQueryClient } from "@tanstack/react-query";
import { apiPost } from "../../api/client";
import type {
  BuyerPasswordResetConfirmRequest,
  BuyerPasswordResetRequest,
} from "../../api/types";
import { buyerMeQueryKey } from "../../shared/buyerSession";
import { sessionQueryKey } from "../../shared/session";
import type { LoginTab } from "./loginTabs";

/** One press of «Надіслати» on /forgot-password. */
export interface PasswordResetRequest {
  /** Whose password: the buyer's or the brand's (`for` of the page). */
  for: LoginTab;
  /** The email of the account, already checked by the form. */
  login: string;
}

/**
 * The outcome of «Надіслати»: "sent" for a buyer (the same whether or not the email has an
 * account), "soon" for a brand (the stub).
 */
export type PasswordResetResult = { status: "sent" } | { status: "soon" };

/**
 * A buyer gets a link by email: POST /api/buyer/password-reset (ADR-0026, api.md §2.3), always
 * 204. Brand password reset is still out of the MVP (CLAUDE.md §1.2): nothing is sent, the page
 * shows the stub message.
 */
export async function requestPasswordReset(
  request: PasswordResetRequest,
  post: (
    path: string,
    body: BuyerPasswordResetRequest,
  ) => Promise<void> = apiPost,
): Promise<PasswordResetResult> {
  if (request.for === "brand") return { status: "soon" };
  await post("/api/buyer/password-reset", { email: request.login });
  return { status: "sent" };
}

export function useRequestPasswordReset() {
  return useMutation({
    mutationFn: (request: PasswordResetRequest) =>
      requestPasswordReset(request),
  });
}

/**
 * /reset-password: POST /api/buyer/password-reset/confirm. Every session of the buyer ends on the
 * server, so the cached session and account (if this browser was logged in) are read again.
 */
export function useConfirmPasswordReset() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (body: BuyerPasswordResetConfirmRequest) =>
      apiPost<void>("/api/buyer/password-reset/confirm", body),
    onSuccess: async () => {
      queryClient.removeQueries({ queryKey: buyerMeQueryKey });
      await queryClient.invalidateQueries({ queryKey: sessionQueryKey });
    },
  });
}
