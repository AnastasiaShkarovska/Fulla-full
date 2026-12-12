import type {
  RecommendationRow,
  RecommendationsGuestRequest,
} from "../../api/types";
import { FAVORITES_LIMIT_GUEST } from "../../shared/favoritesLimit";
import {
  BRAND_PARAM,
  CATEGORY_PARAM,
  COLOR_PARAM,
} from "../../shared/filterLinks";
import { categoryLabels } from "../../shared/messages";

/** The tabs of /favorites; «Для тебе» is ?tab=for-you, «Обране» is no ?tab. */
export type FavoritesTab = "favorites" | "for-you";
export const TAB_PARAM = "tab";
export const FOR_YOU_TAB = "for-you";

export function tabOf(params: URLSearchParams): FavoritesTab {
  return params.get(TAB_PARAM) === FOR_YOU_TAB ? "for-you" : "favorites";
}

/** The URL's query with this tab (the other parameters stay). */
export function withTab(
  params: URLSearchParams,
  tab: FavoritesTab,
): URLSearchParams {
  const next = new URLSearchParams(params);
  if (tab === "for-you") next.set(TAB_PARAM, FOR_YOU_TAB);
  else next.delete(TAB_PARAM);
  next.delete("page");
  return next;
}

/** The tab an arrow key, Home or End moves to; null for any other key. */
export function tabAfterKey(
  key: string,
  current: FavoritesTab,
): FavoritesTab | null {
  const tabs: FavoritesTab[] = ["favorites", "for-you"];
  const index = tabs.indexOf(current);
  switch (key) {
    case "ArrowRight":
      return tabs[(index + 1) % tabs.length] ?? null;
    case "ArrowLeft":
      return tabs[(index - 1 + tabs.length) % tabs.length] ?? null;
    case "Home":
      return tabs[0] ?? null;
    case "End":
      return tabs[tabs.length - 1] ?? null;
    default:
      return null;
  }
}

/** Every request of «Для тебе»: invalidated after a purchase (CheckoutPage). */
export const recommendationsRootKey = ["recommendations"] as const;

/**
 * The query of «Для тебе». The liked IDs are in the key, so a like (or an unlike) anywhere asks
 * again; a buyer's are the same list, synced to the server (shared/favoritesSync.ts).
 */
export const recommendationsKey = (
  who: "buyer" | "guest",
  likedIds: readonly string[],
  gender: "women" | "men" | null,
) => [...recommendationsRootKey, who, gender, likedIds.join(",")] as const;

/** The most skipped IDs a guest sends (the server's limit). */
export const MAX_GUEST_SKIPS = 500;

/**
 * A guest's request: the last 50 liked IDs (oldest first) and the cards swiped away in the feed
 * («Не сьогодні»: viewed, not liked), the latest 500.
 */
export function guestRequest(
  likedIds: readonly string[],
  viewedIds: readonly string[],
): RecommendationsGuestRequest {
  const liked = new Set(likedIds);
  return {
    likedIds: likedIds.slice(-FAVORITES_LIMIT_GUEST),
    skippedIds: viewedIds
      .filter((id) => !liked.has(id))
      .slice(-MAX_GUEST_SKIPS),
  };
}

/**
 * «Усі →» of a row: /search with its filters. The search needs words, so ?q= is the first word
 * of the category («Сукні», «Футболки») or, for a brand row, the brand's name.
 */
export function allUrl(row: RecommendationRow): string {
  const params = new URLSearchParams();
  const { category, brand, color } = row.filters;
  const words =
    row.kind === "BRAND" || category === undefined
      ? (row.brandName ?? "")
      : (categoryLabels[category].split(/[\s,]+/)[0] ?? "");
  params.set("q", words);
  if (category !== undefined) params.append(CATEGORY_PARAM, category);
  if (brand !== undefined) params.append(BRAND_PARAM, brand);
  if (color !== undefined) params.append(COLOR_PARAM, color);
  return `/search?${params.toString()}`;
}

/** The first letter of a brand, for its round mark when it has no logo. */
export function brandInitial(name: string | undefined): string {
  return (name ?? "").trim().charAt(0).toUpperCase();
}
