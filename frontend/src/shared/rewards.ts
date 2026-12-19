import { createContext, useContext } from "react";
import { useQuery } from "@tanstack/react-query";
import { getRewards } from "../api/client";
import type { PublicRewards, RewardBadge } from "../api/types";
import { brandKey } from "../features/catalog/catalog";

/**
 * Brand rewards (ADR-0037): one GET /api/rewards per visit, shared by the swipe feed (the soft
 * boost of a brand's cards) and the home page (the «Бренд тижня» slide). The numbers are the
 * server's (ua.fulla.rewards.RewardRules); nothing is counted here.
 */
export const rewardsQueryKey = ["rewards"] as const;

/** A guard against a wrong answer: never more than the biggest boost of the rules (1.2 × 1.3). */
export const MAX_FEED_BOOST = 1.56;

export function useRewards() {
  return useQuery({
    queryKey: rewardsQueryKey,
    queryFn: getRewards,
    staleTime: 10 * 60 * 1000,
  });
}

/** brandKey(name) → the brand's feed multiplier; brands that aren't listed have 1. */
export function feedBoosts(
  rewards: PublicRewards | undefined,
): ReadonlyMap<string, number> {
  const boosts = new Map<string, number>();
  for (const brand of rewards?.brands ?? []) {
    const boost = Math.min(Math.max(brand.feedBoost, 1), MAX_FEED_BOOST);
    if (boost !== 1) boosts.set(brandKey(brand.brandName), boost);
  }
  return boosts;
}

/**
 * What a buyer sees as a brand's award (a small chip with a hint): «Бренд тижня», the level
 * (only «Срібний» / «Золотий») and the four badges.
 */
export type AwardKind = "BRAND_OF_WEEK" | "GOLD" | "SILVER" | RewardBadge;

/**
 * The heaviest first: a brand page and a brand tile show them in this order, a product card
 * only the first («найвагоміший»).
 */
export const AWARD_ORDER: readonly AwardKind[] = [
  "BRAND_OF_WEEK",
  "GOLD",
  "BUYERS_FAVORITE",
  "FEW_RETURNS",
  "FAST_SHIPPING",
  "FAST_REPLIES",
  "SILVER",
];

/** brandKey(name) → its awards, heaviest first; brands without any are not in the map. */
export type BrandAwards = ReadonlyMap<string, readonly AwardKind[]>;

export const NO_AWARDS: BrandAwards = new Map();

export function brandAwards(rewards: PublicRewards | undefined): BrandAwards {
  const kinds = new Map<string, Set<AwardKind>>();
  const add = (brandName: string, kind: AwardKind) => {
    const key = brandKey(brandName);
    const set = kinds.get(key) ?? new Set<AwardKind>();
    set.add(kind);
    kinds.set(key, set);
  };
  if (rewards?.brandOfWeek) add(rewards.brandOfWeek.brandName, "BRAND_OF_WEEK");
  for (const brand of rewards?.brands ?? []) {
    if (brand.tier === "GOLD" || brand.tier === "SILVER")
      add(brand.brandName, brand.tier);
    for (const badge of brand.badges) {
      // Only the badges this client knows: a new one from the server waits for its texts.
      if ((AWARD_ORDER as readonly string[]).includes(badge))
        add(brand.brandName, badge);
    }
  }
  const result = new Map<string, readonly AwardKind[]>();
  for (const [key, set] of kinds)
    result.set(
      key,
      AWARD_ORDER.filter((kind) => set.has(kind)),
    );
  return result;
}

/** The brand's awards, heaviest first ([] for none). */
export function awardsOf(
  awards: BrandAwards,
  brandName: string,
): readonly AwardKind[] {
  return awards.get(brandKey(brandName)) ?? [];
}

/**
 * The awards of every brand, given once by the layout (AwardsProvider, from GET /api/rewards);
 * empty outside it (tests that render a card alone), so a card never needs the query client.
 */
export const BrandAwardsContext = createContext<BrandAwards>(NO_AWARDS);

export function useBrandAwards(brandName: string): readonly AwardKind[] {
  return awardsOf(useContext(BrandAwardsContext), brandName);
}
