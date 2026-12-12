import { useQuery } from "@tanstack/react-query";
import { getSalesSummary } from "../api/client";

/** The page «Акції»: /search?sale=1&sort=discount under its own heading. */
export const SALES_PATH = "/sales";

export const salesSummaryKey = ["sales", "summary"] as const;

/**
 * How many Published cards are on a brand's sale now (GET /api/sales/summary, public). The
 * menus show «Акції» only when it is > 0; 0 while loading or when the request fails.
 */
export function useSalesCount(): number {
  const query = useQuery({
    queryKey: salesSummaryKey,
    queryFn: getSalesSummary,
    staleTime: 5 * 60_000,
    retry: false,
  });
  return query.data?.count ?? 0;
}
