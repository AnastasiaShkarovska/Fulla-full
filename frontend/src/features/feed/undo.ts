/**
 * «Повернути попередню» in the swipe feed (ADR-0021): undo of the last likes / skips.
 *
 * The history lives only in the page's memory (never in localStorage): at most UNDO_LIMIT
 * entries, gone when the page unmounts or the filters change. An entry keeps what the state
 * was before the decision, so undo puts everything back as it was instead of guessing:
 * the progress (the card is unviewed again), the brand scores, and — only when that very
 * swipe added it — the product in «Вподобане».
 * Pure functions only (no React).
 */
import type { ProductList } from "../../shared/productLists";
import type { BrandScores } from "./brandAffinity";
import type { FeedProgress } from "./queue";
import type { SwipeMemory } from "./swipeMemory";

/** How many decisions in a row can be undone. */
export const UNDO_LIMIT = 5;

export interface UndoEntry {
  cardId: string;
  /** "right" = like, "left" = «Не сьогодні»: the returned card comes back from this side. */
  direction: "left" | "right";
  /** This swipe put the product into «Вподобане» (it was not there before). */
  addedToFavorites: boolean;
  progressBefore: FeedProgress;
  scoresBefore: BrandScores;
  /** The swipe memory before it (ADR-0031: streaks, recent skips, what was seen). */
  memoryBefore?: SwipeMemory;
}

/** The history with the filter key it belongs to: another key means it was cleared. */
export interface UndoHistory {
  filterKey: string;
  entries: readonly UndoEntry[];
}

export const emptyUndoHistory = (filterKey: string): UndoHistory => ({
  filterKey,
  entries: [],
});

/** The entries that still count: none once the filters changed. */
export function undoEntries(
  history: UndoHistory,
  filterKey: string,
): readonly UndoEntry[] {
  return history.filterKey === filterKey ? history.entries : [];
}

/** Remembers one decision; the oldest goes when there are more than UNDO_LIMIT. */
export function pushUndo(
  history: UndoHistory,
  filterKey: string,
  entry: UndoEntry,
): UndoHistory {
  return {
    filterKey,
    entries: [...undoEntries(history, filterKey), entry].slice(-UNDO_LIMIT),
  };
}

/**
 * Whether «Повернути попередню» works now: there is something to undo, no card is flying off
 * or coming back (a double press is ignored), and no panel or dialog is open.
 */
export function canUndo(
  entries: readonly UndoEntry[],
  state: { flying: boolean; returning: boolean; panelOpen: boolean },
): boolean {
  return (
    entries.length > 0 && !state.flying && !state.returning && !state.panelOpen
  );
}

export interface UndoResult {
  entry: UndoEntry;
  history: UndoHistory;
  /** The progress and the brand scores as they were before that decision. */
  progress: FeedProgress;
  scores: BrandScores;
  /** The swipe memory before it; undefined for an entry without one. */
  memory?: SwipeMemory;
}

/**
 * Undoes the last decision: takes it from the history, removes the product from «Вподобане»
 * if (and only if) that swipe added it — already removed by the buyer is fine — and tells the
 * session to forget the card as viewed. Returns the state to put back, or null when there is
 * nothing to undo.
 */
export function undoLast(
  history: UndoHistory,
  filterKey: string,
  effects: {
    favorites: Pick<ProductList, "remove">;
    forgetViewed: (cardId: string) => void;
  },
): UndoResult | null {
  const entries = undoEntries(history, filterKey);
  const entry = entries[entries.length - 1];
  if (entry === undefined) return null;
  if (entry.direction === "right" && entry.addedToFavorites) {
    effects.favorites.remove(entry.cardId);
  }
  effects.forgetViewed(entry.cardId);
  return {
    entry,
    history: { filterKey, entries: entries.slice(0, -1) },
    progress: entry.progressBefore,
    scores: entry.scoresBefore,
    memory: entry.memoryBefore,
  };
}

/**
 * The deck after an undo: the returned card on top, the card that was on top right under it,
 * the rest of the queue in the same order.
 */
export function deckAfterUndo(
  ids: readonly string[],
  cardId: string,
): string[] {
  return [cardId, ...ids.filter((id) => id !== cardId)];
}
