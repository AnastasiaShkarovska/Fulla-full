import { useQuery } from "@tanstack/react-query";
import { apiGet } from "../api/client";
import type { BuyerMe } from "../api/types";
import { useSession } from "./session";

export const buyerMeQueryKey = ["buyer", "me"] as const;

export function getBuyerMe(): Promise<BuyerMe> {
  return apiGet<BuyerMe>("/api/buyer/me");
}

export interface BuyerSession {
  /** Still asking the server who is logged in. */
  isPending: boolean;
  /** A registered buyer is logged in in this browser (api.md §2.3, ADR-0012). */
  isLoggedIn: boolean;
  /** The buyer's account; null for a guest, a brand and while loading. */
  buyer: BuyerMe | null;
}

/**
 * Who the buyer is (GET /api/buyer/me). Asked only when GET /api/session says a buyer is
 * logged in, so a guest never sends a request that answers 401. After login, register and
 * logout resetForNewSession() refreshes both.
 */
export function useBuyerSession(): BuyerSession {
  const session = useSession();
  const isBuyer = session.data?.accountType === "BUYER";
  const me = useQuery({
    queryKey: buyerMeQueryKey,
    queryFn: getBuyerMe,
    enabled: isBuyer,
    retry: false,
  });
  const buyer = isBuyer ? (me.data ?? null) : null;
  return {
    isPending: session.isPending || (isBuyer && me.isPending),
    isLoggedIn: buyer !== null,
    buyer,
  };
}
