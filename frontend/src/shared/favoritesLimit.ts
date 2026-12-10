import { useSyncExternalStore } from "react";
import { useBuyerSession } from "./buyerSession";

/**
 * How many products «Вподобане» holds (ADR-0012). The one place of these numbers on the
 * frontend; the backend has FavoritesService.FAVORITES_LIMIT_ACCOUNT / _PLUS and sends a
 * buyer's own limit in GET /api/buyer/me (`favoritesLimit`).
 */
export const FAVORITES_LIMIT_GUEST = 50;
export const FAVORITES_LIMIT_ACCOUNT = 120;
/** With an active FULLA+ (ADR-0030). */
export const FAVORITES_LIMIT_PLUS = 220;

/** Fewer free places than this: the counter on /favorites turns to the warning colour. */
export const FAVORITES_WARNING_LEFT = 3;

/** Who keeps the list: a guest (this browser), a buyer, a buyer with FULLA+. */
export type FavoritesTier = "guest" | "account" | "plus";

export interface FavoritesLimit {
  limit: number;
  /** A registered buyer is logged in (their «Вподобане» is on the server). */
  isAccount: boolean;
  /** What more is possible: a guest can log in, a buyer can get FULLA+, FULLA+ is the top. */
  tier: FavoritesTier;
}

/**
 * The limit for a guest (50 in this browser) or a logged-in buyer: the server's
 * `favoritesLimit` (120, 220 with FULLA+); 120 while it is not known.
 */
export function favoritesLimitFor(
  isAccount: boolean,
  serverLimit?: number,
): FavoritesLimit {
  if (!isAccount) {
    return { limit: FAVORITES_LIMIT_GUEST, isAccount: false, tier: "guest" };
  }
  const limit = serverLimit ?? FAVORITES_LIMIT_ACCOUNT;
  return {
    limit,
    isAccount: true,
    tier: limit >= FAVORITES_LIMIT_PLUS ? "plus" : "account",
  };
}

/** The limit for the person using the page (useBuyerSession: GET /api/buyer/me). */
export function useFavoritesLimit(): FavoritesLimit {
  const { isLoggedIn, buyer } = useBuyerSession();
  return favoritesLimitFor(isLoggedIn, buyer?.favoritesLimit);
}

/** True when the counter shows the warning colour: ≤ FAVORITES_WARNING_LEFT places left. */
export function isNearLimit(count: number, limit: number): boolean {
  return limit - count <= FAVORITES_WARNING_LEFT;
}

/* ---------- «Вподобане заповнене»: one dialog for the whole app ---------- */

let dialogOpen = false;
const listeners = new Set<() => void>();

function setDialogOpen(open: boolean) {
  if (dialogOpen === open) return;
  dialogOpen = open;
  listeners.forEach((listener) => listener());
}

/** A like or a heart hit the limit: show FavoritesLimitDialog (rendered once in Layout). */
export function showFavoritesLimit(): void {
  setDialogOpen(true);
}

export function hideFavoritesLimit(): void {
  setDialogOpen(false);
}

export function useFavoritesLimitOpen(): boolean {
  return useSyncExternalStore(
    (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    () => dialogOpen,
    () => false,
  );
}
