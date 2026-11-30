/**
 * «Повернути попередню» (ADR-0021). The flows below use the same functions as FeedPage.decide
 * and FeedPage.undo: swipeOutcome → addToFavorites → pushUndo, then undoLast → restore.
 */
import { describe, expect, it } from "vitest";
import {
  addToFavorites,
  createFavoriteList,
  type ProductList,
} from "../../shared/productLists";
import { memoryStorage } from "../../shared/testStorage";
import { NO_SCORES, scoresAfterSwipe, type BrandScores } from "./brandAffinity";
import { feedCommandForKey } from "./keyboard";
import {
  currentCard,
  emptyProgress,
  feedReducer,
  swipeOutcome,
  type FeedProgress,
} from "./queue";
import { forgetViewed, loadFeedProgress, saveFeedProgress } from "./session";
import {
  UNDO_LIMIT,
  canUndo,
  deckAfterUndo,
  emptyUndoHistory,
  pushUndo,
  undoEntries,
  undoLast,
  type UndoHistory,
} from "./undo";

const card = (n: number) => ({
  id: `card-${n}`,
  name: `Товар ${n}`,
  brandName: n % 2 ? "Brand A" : "Brand B",
  priceUah: 1000,
  photoUrl: "https://img.example/x.jpg",
  productUrl: "https://brand.example/x",
});
const FEED = Array.from({ length: 8 }, (_, i) => card(i + 1));
const KEY = "filters";

interface State {
  progress: FeedProgress;
  scores: BrandScores;
  history: UndoHistory;
}

/** FeedPage.decide without React: returns the new state (unchanged when blocked). */
function decide(
  state: State,
  favorites: ProductList,
  n: number,
  direction: "left" | "right",
  limit = 25,
): State {
  const c = card(n);
  const outcome = swipeOutcome(
    state.progress,
    favorites.read(),
    c.id,
    direction,
    limit,
  );
  if (outcome.blocked || outcome.progress === state.progress) return state;
  const favorite =
    direction === "right" ? addToFavorites(c, favorites, limit) : null;
  return {
    progress: outcome.progress,
    scores: scoresAfterSwipe(
      state.scores,
      state.progress,
      outcome,
      c,
      direction,
    ),
    history: pushUndo(state.history, KEY, {
      cardId: c.id,
      direction,
      addedToFavorites: favorite === "added",
      progressBefore: state.progress,
      scoresBefore: state.scores,
    }),
  };
}

function setup() {
  const storage = memoryStorage();
  const favorites = createFavoriteList(() => storage);
  const state: State = {
    progress: emptyProgress,
    scores: NO_SCORES,
    history: emptyUndoHistory(KEY),
  };
  const undo = (s: State): State | null => {
    const result = undoLast(s.history, KEY, {
      favorites,
      forgetViewed: (id) => forgetViewed(id, storage),
    });
    if (result === null) return null;
    return {
      progress: feedReducer(s.progress, {
        type: "restore",
        progress: result.progress,
      }),
      scores: result.scores,
      history: result.history,
    };
  };
  return { storage, favorites, state, undo };
}

describe("undo of a like", () => {
  it("the card is current again and the product leaves «Вподобане»", () => {
    const { favorites, state, undo } = setup();
    const liked = decide(state, favorites, 1, "right");
    expect(currentCard(FEED, liked.progress)?.id).toBe("card-2");
    expect(favorites.has("card-1")).toBe(true);

    const back = undo(liked)!;
    expect(currentCard(FEED, back.progress)?.id).toBe("card-1");
    expect(favorites.has("card-1")).toBe(false);
  });

  it("a product that was in «Вподобане» before the like stays there", () => {
    const { favorites, state, undo } = setup();
    favorites.add(card(1));
    const back = undo(decide(state, favorites, 1, "right"))!;
    expect(currentCard(FEED, back.progress)?.id).toBe("card-1");
    expect(favorites.has("card-1")).toBe(true);
  });

  it("a product the buyer already removed from «Вподобане» is fine", () => {
    const { favorites, state, undo } = setup();
    const liked = decide(state, favorites, 1, "right");
    favorites.remove("card-1");
    expect(() => undo(liked)).not.toThrow();
    expect(favorites.has("card-1")).toBe(false);
  });
});

describe("undo of a skip", () => {
  it("the card is current again; «Вподобане» is not touched", () => {
    const { favorites, state, undo } = setup();
    favorites.add(card(5));
    const skipped = decide(state, favorites, 1, "left");
    const back = undo(skipped)!;
    expect(currentCard(FEED, back.progress)?.id).toBe("card-1");
    expect(favorites.read().map((item) => item.id)).toEqual(["card-5"]);
  });

  it("the card is forgotten in localStorage too (session.ts)", () => {
    const { storage, favorites, state, undo } = setup();
    const skipped = decide(state, favorites, 1, "left");
    saveFeedProgress(skipped.progress, storage);
    const back = undo(skipped)!;
    saveFeedProgress(back.progress, storage);
    expect(loadFeedProgress(storage).viewedIds).not.toContain("card-1");
  });
});

describe("the history", () => {
  it(`keeps ${UNDO_LIMIT}: after 6 decisions only 5 can be undone, then nothing`, () => {
    const { favorites, state, undo } = setup();
    let s = state;
    for (let n = 1; n <= 6; n++) s = decide(s, favorites, n, "left");
    expect(undoEntries(s.history, KEY)).toHaveLength(UNDO_LIMIT);
    for (let i = 0; i < UNDO_LIMIT; i++) s = undo(s)!;
    // The first decision is final: card-1 stays viewed, card-2 is on top again.
    expect(currentCard(FEED, s.progress)?.id).toBe("card-2");
    expect(undo(s)).toBeNull();
    const idle = { flying: false, returning: false, panelOpen: false };
    expect(canUndo(undoEntries(s.history, KEY), idle)).toBe(false);
  });

  it("a like blocked by the «Вподобане» limit is not remembered", () => {
    const { favorites, state } = setup();
    favorites.add(card(7));
    const blocked = decide(state, favorites, 1, "right", 1);
    expect(blocked).toBe(state);
    expect(undoEntries(blocked.history, KEY)).toHaveLength(0);
  });

  it("is cleared when the filters change", () => {
    const { favorites, state } = setup();
    const s = decide(state, favorites, 1, "left");
    expect(undoEntries(s.history, KEY)).toHaveLength(1);
    expect(undoEntries(s.history, "other filters")).toEqual([]);
    expect(
      undoLast(s.history, "other filters", {
        favorites,
        forgetViewed: () => {},
      }),
    ).toBeNull();
  });

  it("is ignored while a card flies off or comes back, and with a panel open", () => {
    const { favorites, state } = setup();
    const entries = undoEntries(
      decide(state, favorites, 1, "left").history,
      KEY,
    );
    const idle = { flying: false, returning: false, panelOpen: false };
    expect(canUndo(entries, idle)).toBe(true);
    expect(canUndo(entries, { ...idle, flying: true })).toBe(false);
    expect(canUndo(entries, { ...idle, returning: true })).toBe(false);
    expect(canUndo(entries, { ...idle, panelOpen: true })).toBe(false);
    expect(canUndo([], idle)).toBe(false);
  });
});

describe("brand scores", () => {
  it("go back to the snapshot before the decision", () => {
    const { favorites, state, undo } = setup();
    const first = decide(state, favorites, 1, "right");
    const second = decide(first, favorites, 3, "right");
    expect(second.scores).not.toEqual(first.scores);
    const back = undo(second)!;
    expect(back.scores).toBe(first.scores);
    expect(undo(back)!.scores).toBe(NO_SCORES);
  });
});

describe("the deck after an undo", () => {
  it("the returned card on top, the card that was on top under it, the rest as before", () => {
    expect(deckAfterUndo(["c2", "c3", "c4"], "c1")).toEqual([
      "c1",
      "c2",
      "c3",
      "c4",
    ]);
  });
});

describe("keys: Backspace and Ctrl/Cmd+Z", () => {
  it("undo on the page", () => {
    expect(feedCommandForKey({ key: "Backspace" })).toBe("undo");
    expect(feedCommandForKey({ key: "z", ctrlKey: true })).toBe("undo");
    expect(feedCommandForKey({ key: "z", metaKey: true })).toBe("undo");
    // Ukrainian layout: the same key gives «я».
    expect(feedCommandForKey({ key: "я", ctrlKey: true, code: "KeyZ" })).toBe(
      "undo",
    );
    expect(feedCommandForKey({ key: "Backspace", targetTag: "BUTTON" })).toBe(
      "undo",
    );
  });

  it("never in a field, on «На сайт бренду», or as redo / another chord", () => {
    expect(
      feedCommandForKey({ key: "Backspace", targetTag: "INPUT" }),
    ).toBeNull();
    expect(
      feedCommandForKey({ key: "z", ctrlKey: true, targetTag: "TEXTAREA" }),
    ).toBeNull();
    expect(
      feedCommandForKey({ key: "Backspace", targetEditable: true }),
    ).toBeNull();
    expect(
      feedCommandForKey({ key: "Backspace", targetNoSwipe: true }),
    ).toBeNull();
    expect(
      feedCommandForKey({ key: "z", ctrlKey: true, shiftKey: true }),
    ).toBeNull();
    expect(
      feedCommandForKey({ key: "z", altKey: true, ctrlKey: true }),
    ).toBeNull();
    expect(feedCommandForKey({ key: "z" })).toBeNull();
    expect(feedCommandForKey({ key: "Backspace", ctrlKey: true })).toBeNull();
  });

  it("the other keys work as before", () => {
    expect(feedCommandForKey({ key: "ArrowRight" })).toBe("like");
    expect(feedCommandForKey({ key: "ArrowLeft" })).toBe("skip");
    expect(feedCommandForKey({ key: "o", ctrlKey: true })).toBeNull();
  });
});
