/**
 * The card queue of the swipe feed (US-08.1, US-09, US-10, INV-05).
 *
 * Decisions are keyed by card ID, not by timers: a second like/skip for an ID that is
 * already decided is ignored, so a fast double press never skips the next card (US-10 S2).
 * Swipe, buttons and keyboard all dispatch the same actions (BR-11).
 *
 * The viewed IDs (and the brand scores) are kept in localStorage by session.ts; «Вподобане» by
 * shared/productLists.ts. FeedPage draws the order of the swipe queue by brand (brandAffinity.ts).
 */
import type { CitySelection } from "../../shared/cities";
import { oneCardPerModel } from "../../shared/modelColors";
import { favoriteAddResult } from "../../shared/productLists";
import {
  brandOptions,
  filterCatalog,
  sortByStoreIn,
  type BrandOption,
  type CatalogFilters,
} from "../catalog/catalog";
export interface FeedProgress {
  viewedIds: readonly string[];
  favoriteIds: readonly string[];
}

export type FeedAction =
  | { type: "like"; id: string }
  | { type: "skip"; id: string }
  /** «Повернути попередню» (undo.ts, ADR-0021): the progress as it was before the decision. */
  | { type: "restore"; progress: FeedProgress }
  /** A buyer's swipes from the server (ADR-0031 п. 3): added to the viewed IDs. */
  | { type: "merge"; viewedIds: readonly string[] };

export const emptyProgress: FeedProgress = { viewedIds: [], favoriteIds: [] };

export function feedReducer(
  state: FeedProgress,
  action: FeedAction,
): FeedProgress {
  if (action.type === "restore") return action.progress;
  if (action.type === "merge") {
    const known = new Set(state.viewedIds);
    const added = action.viewedIds.filter((id) => !known.has(id));
    return added.length === 0
      ? state
      : { ...state, viewedIds: [...state.viewedIds, ...added] };
  }
  if (state.viewedIds.includes(action.id)) return state;
  const viewedIds = [...state.viewedIds, action.id];
  if (action.type === "skip") return { ...state, viewedIds };
  const favoriteIds = state.favoriteIds.includes(action.id)
    ? state.favoriteIds
    : [...state.favoriteIds, action.id];
  return { viewedIds, favoriteIds };
}

function isDecided(progress: FeedProgress, id: string): boolean {
  return progress.viewedIds.includes(id) || progress.favoriteIds.includes(id);
}

/** Cards not yet liked or skipped, in feed order (brands mixed round by round, shuffle.ts). */
export function pendingCards<T extends { id: string; modelKey?: string }>(
  items: readonly T[],
  progress: FeedProgress,
  /** Every card the decisions may be about (default `items`): their models are decided too. */
  all: readonly T[] = items,
): T[] {
  // Colour switching: one card per model (the other colours are on the open card), and none
  // once any colour of it was liked or skipped.
  const decidedModels = new Set(
    all
      .filter(
        (item) => item.modelKey !== undefined && isDecided(progress, item.id),
      )
      .map((item) => item.modelKey),
  );
  return oneCardPerModel(
    items.filter(
      (item) =>
        !isDecided(progress, item.id) &&
        (item.modelKey === undefined || !decidedModels.has(item.modelKey)),
    ),
  );
}

/** The card to show now, or null when everything is viewed («Ви переглянули всі…»). */
export function currentCard<T extends { id: string; modelKey?: string }>(
  items: readonly T[],
  progress: FeedProgress,
): T | null {
  return pendingCards(items, progress)[0] ?? null;
}

/* ---------- Filters on /feed (the catalogue's, shared through the URL) ---------- */

type FilterableCard = {
  id: string;
  priceUah: number;
  brandName: string;
  brandStoreCities?: readonly string[];
  modelKey?: string;
};

/**
 * The swipe queue under the filters: unviewed cards that pass them, in feed order. Progress is
 * never reset by a filter change, so a viewed card never comes back.
 */
export function filteredQueue<T extends FilterableCard>(
  items: readonly T[],
  filters: CatalogFilters,
  progress: FeedProgress,
  selection: CitySelection = { kind: "all" },
): T[] {
  return pendingCards(
    sortByStoreIn(filterCatalog(items, filters, selection), selection),
    progress,
  );
}

/**
 * The «Бренд» group of the /feed drawer counts unviewed cards (not the whole catalogue). A
 * chosen brand with nothing left stays in the list with 0, so it can still be unticked.
 */
export function feedBrandOptions(
  pending: readonly { brandName: string }[],
  all: readonly BrandOption[],
  selected: readonly string[],
): BrandOption[] {
  const options = brandOptions(pending);
  const present = new Set(options.map((option) => option.key));
  for (const key of selected) {
    if (present.has(key)) continue;
    const known = all.find((option) => option.key === key);
    if (known) options.push({ ...known, count: 0 });
  }
  return options.sort((a, b) => a.label.localeCompare(b.label, "uk"));
}

/**
 * Which end of the feed to show when there is no card: «За цими фільтрами нових карток немає»
 * (filters hide the unviewed cards) or «Ви переглянули всі…» (nothing unviewed at all).
 */
export function feedEndState(
  pendingAll: number,
  pendingFiltered: number,
  activeFilters: number,
): "cards" | "filtered" | "allViewed" {
  if (pendingFiltered > 0) return "cards";
  return activeFilters > 0 && pendingAll > 0 ? "filtered" : "allViewed";
}

/**
 * What a swipe does to the queue. A like (swipe right, «Сподобалось», →) of a NEW product while
 * «Вподобане» is full is blocked: the progress stays as it is, so the card stays on screen and
 * is not counted as viewed (the user may skip it or free a place). A like of a product already
 * in «Вподобане», and every skip, work as always.
 */
export function swipeOutcome(
  progress: FeedProgress,
  favorites: readonly { id: string }[],
  cardId: string,
  direction: "left" | "right",
  limit: number,
): { progress: FeedProgress; blocked: boolean } {
  if (
    direction === "right" &&
    favoriteAddResult(favorites, cardId, limit) === "limit"
  ) {
    return { progress, blocked: true };
  }
  return {
    progress: feedReducer(progress, {
      type: direction === "right" ? "like" : "skip",
      id: cardId,
    }),
    blocked: false,
  };
}
