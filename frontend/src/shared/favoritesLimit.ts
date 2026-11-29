import { useSyncExternalStore } from "react";
import { useBuyerSession } from "./buyerSession";

/**
 * How many products «Вподобане» holds (ADR-0012). The one place of these numbers on the
 * frontend; the backend has FavoritesService.FAVORITES_LIMIT_ACCOUNT.
 */
export const FAVORITES_LIMIT_GUEST = 25;
export const FAVORITES_LIMIT_ACCOUNT = 100;

/** Fewer free places than this: the counter on /favorites turns to the warning colour. */
export const FAVORITES_WARNING_LEFT = 3;

export interface FavoritesLimit {
  limit: number;
  /** A registered buyer is logged in (their «Вподобане» is on the server). */
  isAccount: boolean;
}

/** The limit for a guest (25 in this browser) or a logged-in buyer (100 on the server). */
export function favoritesLimitFor(isAccount: boolean): FavoritesLimit {
  return {
    limit: isAccount ? FAVORITES_LIMIT_ACCOUNT : FAVORITES_LIMIT_GUEST,
    isAccount,
  };
}

/** The limit for the person using the page (useBuyerSession: GET /api/buyer/me). */
export function useFavoritesLimit(): FavoritesLimit {
  return favoritesLimitFor(useBuyerSession().isLoggedIn);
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
