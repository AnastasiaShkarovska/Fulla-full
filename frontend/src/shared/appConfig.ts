import { useQuery } from "@tanstack/react-query";
import { apiGet } from "../api/client";
import type { AppConfig } from "../api/types";

export const appConfigQueryKey = ["config"] as const;

/** The flags of the backend (GET /api/config, ADR-0029); asked once per page load. */
export function useAppConfig() {
  return useQuery({
    queryKey: appConfigQueryKey,
    queryFn: () => apiGet<AppConfig>("/api/config"),
    staleTime: Infinity,
    retry: false,
  });
}

/**
 * Is checkout on the platform switched on (fulla.checkout.enabled)? False while loading and on
 * any error: then the site behaves exactly as before («купити на сайті бренду»).
 */
export function useCheckoutEnabled(): boolean {
  return useAppConfig().data?.checkoutEnabled === true;
}

/**
 * ADR-0033: FULLA's own discounts (promo codes, bonuses, «Щасливий свайп», FULLA+ −5 %). False
 * while loading, on any error and while `fulla.platform-funded-discounts` is off: then nothing
 * of them is shown (the code and the tables stay).
 */
export function usePlatformDiscounts(): boolean {
  return useAppConfig().data?.platformFundedDiscounts === true;
}

/**
 * ADR-0036: a card is «Новинка» this many days after its first publication (the server's
 * NEW_ARRIVAL_DAYS); null while loading or from an older backend — then no text names a number.
 */
export function useNewArrivalDays(): number | null {
  return useAppConfig().data?.newArrivalDays ?? null;
}
