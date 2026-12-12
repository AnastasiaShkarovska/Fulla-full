import { useQuery } from "@tanstack/react-query";
import { getBonuses } from "../api/client";
import { useBuyerSession } from "./buyerSession";

export const bonusesQueryKey = ["buyer", "bonuses"] as const;

/**
 * The logged-in buyer's bonus account (GET /api/buyer/bonuses): the side menu's «Бонусний
 * рахунок» and /info/bonuses. Never asked for a guest (it would answer 401).
 */
export function useBonuses() {
  const { isLoggedIn, isPending } = useBuyerSession();
  const query = useQuery({
    queryKey: bonusesQueryKey,
    queryFn: getBonuses,
    enabled: isLoggedIn,
    staleTime: 60_000,
    retry: false,
  });
  return { isLoggedIn, sessionPending: isPending, query };
}
