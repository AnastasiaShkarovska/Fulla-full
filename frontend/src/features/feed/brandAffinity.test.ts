import { describe, expect, it } from "vitest";
import { brokenStorage, memoryStorage } from "../../shared/testStorage";
import {
  DECAY,
  MAX_IN_A_ROW,
  MAX_WEIGHT,
  MIN_SCORE,
  MIN_WEIGHT,
  NO_SCORES,
  affinityKey,
  arrangeDeck,
  brandWeight,
  orderByAffinity,
  pickWeighted,
  recordDecision,
  scoresAfterSwipe,
  type BrandScores,
} from "./brandAffinity";
import { emptyProgress, feedReducer, swipeOutcome } from "./queue";
import {
  FEED_SESSION_STORAGE_KEY,
  loadBrandScores,
  loadFeedProgress,
  saveBrandScores,
  saveFeedProgress,
} from "./session";

/** A small deterministic generator (mulberry32), so every test run is the same. */
function seeded(seed: number): () => number {
  let a = seed;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const cards = (brandName: string, count: number) =>
  Array.from({ length: count }, (_, i) => ({
    id: `${brandName}-${i + 1}`,
    brandName,
  }));

function decide(
  scores: BrandScores,
  key: string,
  direction: "like" | "skip",
  times: number,
): BrandScores {
  let next = scores;
  for (let i = 0; i < times; i++) next = recordDecision(next, key, direction);
  return next;
}

describe("scores and weights", () => {
  it("3 likes of A → the top weight; then 3 skips of A → below 1", () => {
    const liked = decide(NO_SCORES, "a", "like", 3);
    expect(brandWeight(liked, "a")).toBe(MAX_WEIGHT);
    const cooled = decide(liked, "a", "skip", 3);
    expect(brandWeight(cooled, "a")).toBeLessThan(1);
  });

  it("3 skips of B → below 1 but never below MIN_WEIGHT; B stays in the queue", () => {
    const scores = decide(NO_SCORES, "b", "skip", 3);
    const weight = brandWeight(scores, "b");
    expect(weight).toBeLessThan(1);
    expect(weight).toBeGreaterThanOrEqual(MIN_WEIGHT);
    const deck = arrangeDeck([...cards("A", 3), ...cards("B", 3)], {
      scores,
      random: seeded(1),
    });
    expect(deck.filter((card) => card.brandName === "B")).toHaveLength(3);
  });

  it("every decision first fades all scores by DECAY, then ±1 for the card's brand", () => {
    const scores = recordDecision({ a: 2, b: -1 }, "b", "like");
    expect(scores.a).toBeCloseTo(2 * DECAY);
    expect(scores.b).toBeCloseTo(-1 * DECAY + 1);
  });

  it("drops scores near 0, so the stored map stays small", () => {
    let scores: BrandScores = recordDecision(NO_SCORES, "old", "like");
    for (let i = 0; i < 40; i++)
      scores = recordDecision(scores, `b${i}`, "skip");
    expect(scores).not.toHaveProperty("old");
    expect(Object.values(scores).every((s) => Math.abs(s) >= MIN_SCORE)).toBe(
      true,
    );
    expect(Object.keys(scores).length).toBeLessThan(25);
  });

  it("a brand without a score weighs 1", () => {
    expect(brandWeight(NO_SCORES, "new")).toBe(1);
  });
});

describe("affinityKey", () => {
  it("is the brandKey, or brand/collection for a marketplace collection", () => {
    expect(affinityKey({ brandName: "MINT" })).toBe("mint");
    expect(affinityKey({ brandName: " Mint " })).toBe("mint");
    expect(
      affinityKey({ brandName: "Всі. Свої", collectionName: "SIL’" }),
    ).toBe("всі. свої/sil'");
  });
});

describe("weighted brand choice", () => {
  it("over 1000 draws weight 4 beats weight 1, which beats weight 0.25", () => {
    const scores = { heavy: 2, light: -2 }; // 2^2 = 4, 2^0 = 1, 2^-2 = 0.25
    expect(brandWeight(scores, "heavy")).toBe(4);
    expect(brandWeight(scores, "plain")).toBe(1);
    expect(brandWeight(scores, "light")).toBe(0.25);
    const random = seeded(42);
    const counts: Record<string, number> = { heavy: 0, plain: 0, light: 0 };
    for (let i = 0; i < 1000; i++) {
      counts[pickWeighted(["heavy", "plain", "light"], scores, random)]! += 1;
    }
    // Expected ≈ 762 / 190 / 48.
    expect(counts.heavy).toBeGreaterThan(2 * counts.plain!);
    expect(counts.plain).toBeGreaterThan(2 * counts.light!);
    expect(counts.light).toBeGreaterThan(0);
  });

  it("chooses by brand weight, not by how many cards a brand has", () => {
    const random = seeded(7);
    let small = 0;
    for (let i = 0; i < 500; i++) {
      const [first] = orderByAffinity(
        [...cards("Big", 20), ...cards("Small", 1)],
        {
          scores: NO_SCORES,
          random,
        },
      );
      if (first!.brandName === "Small") small += 1;
    }
    // Equal weights: about half, far above 1/21 of the cards.
    expect(small).toBeGreaterThan(200);
  });
});

describe("MAX_IN_A_ROW", () => {
  const maxRun = (keys: readonly string[]) => {
    let best = 0;
    let run = 0;
    keys.forEach((key, i) => {
      run = i > 0 && keys[i - 1] === key ? run + 1 : 1;
      best = Math.max(best, run);
    });
    return best;
  };

  it("no more than MAX_IN_A_ROW of one brand in a row while another brand has cards", () => {
    const scores = decide(NO_SCORES, "a", "like", 5);
    for (let seed = 1; seed <= 30; seed++) {
      const order = orderByAffinity([...cards("A", 6), ...cards("B", 3)], {
        scores,
        random: seeded(seed),
      }).map((card) => card.brandName);
      const lastB = order.lastIndexOf("B");
      expect(maxRun(order.slice(0, lastB + 1))).toBeLessThanOrEqual(
        MAX_IN_A_ROW,
      );
      expect(order).toHaveLength(9);
    }
  });

  it("counts the cards just decided (recentKeys) too", () => {
    const order = orderByAffinity([...cards("A", 3), ...cards("B", 3)], {
      scores: { a: 5 },
      random: seeded(3),
      recentKeys: ["a", "a"],
    });
    expect(order[0]!.brandName).toBe("B");
  });

  it("when only one brand is left, all its cards follow", () => {
    const order = orderByAffinity(cards("A", 5), {
      scores: NO_SCORES,
      random: seeded(1),
      recentKeys: ["a", "a"],
    });
    expect(order.map((card) => card.id).sort()).toEqual(
      cards("A", 5).map((card) => card.id),
    );
  });
});

describe("deck stability", () => {
  const feed = [...cards("A", 4), ...cards("B", 4), ...cards("C", 4)];

  it("the card under the top one does not change after a decision", () => {
    let deck = arrangeDeck(feed, { scores: NO_SCORES, random: seeded(5) });
    let scores: BrandScores = NO_SCORES;
    for (let step = 0; step < 8; step++) {
      const [top, under] = deck;
      scores = recordDecision(
        scores,
        affinityKey(top!),
        step % 2 ? "like" : "skip",
      );
      const rest = deck.slice(1);
      deck = arrangeDeck(rest, {
        head: [under!.id],
        scores,
        random: seeded(100 + step),
      });
      expect(deck[0]).toBe(under);
      expect(deck).toHaveLength(rest.length);
    }
  });

  it("keeps the cards on screen when the queue is drawn again; drops ones no longer in it", () => {
    const deck = arrangeDeck(feed, {
      head: ["B-2", "gone", "A-3"],
      scores: NO_SCORES,
      random: seeded(9),
    });
    expect(deck.slice(0, 2).map((card) => card.id)).toEqual(["B-2", "A-3"]);
    expect(new Set(deck.map((card) => card.id)).size).toBe(feed.length);
  });

  it("brands with a shop in the buyer's city still come first", () => {
    const local = cards("Local", 2).map((card) => ({
      ...card,
      brandStoreCities: ["lviv"],
    }));
    const deck = arrangeDeck([...cards("Far", 4), ...local], {
      scores: { far: 3 },
      random: seeded(2),
      selection: { kind: "city", key: "lviv" },
    });
    expect(deck.slice(0, 2).every((card) => card.brandName === "Local")).toBe(
      true,
    );
  });
});

describe("scoresAfterSwipe: only real decisions count", () => {
  const card = { id: "a1", brandName: "A" };
  const scores = { a: 1 };

  it("a like or skip changes the scores", () => {
    const outcome = swipeOutcome(emptyProgress, [], "a1", "right", 25);
    expect(
      scoresAfterSwipe(scores, emptyProgress, outcome, card, "right").a,
    ).toBeCloseTo(DECAY + 1);
  });

  it("a like blocked by the «Вподобане» limit changes nothing", () => {
    const full = Array.from({ length: 25 }, (_, i) => ({ id: `f${i}` }));
    const outcome = swipeOutcome(emptyProgress, full, "a1", "right", 25);
    expect(outcome.blocked).toBe(true);
    expect(
      scoresAfterSwipe(scores, emptyProgress, outcome, card, "right"),
    ).toBe(scores);
  });

  it("a second decision on the same card changes nothing", () => {
    const viewed = feedReducer(emptyProgress, { type: "skip", id: "a1" });
    const outcome = swipeOutcome(viewed, [], "a1", "left", 25);
    expect(scoresAfterSwipe(scores, viewed, outcome, card, "left")).toBe(
      scores,
    );
  });
});

describe("scores in localStorage (session.ts)", () => {
  it("survive mounting the page again, next to the viewed IDs", () => {
    const storage = memoryStorage();
    saveFeedProgress(
      feedReducer(emptyProgress, { type: "like", id: "a1" }),
      storage,
    );
    const scores = decide(NO_SCORES, "a", "like", 2);
    saveBrandScores(scores, storage);

    // A new page: a new state read from the same storage.
    expect(loadBrandScores(storage)).toEqual(scores);
    expect(loadFeedProgress(storage).viewedIds).toEqual(["a1"]);

    // Saving progress again keeps the scores.
    saveFeedProgress(
      feedReducer(loadFeedProgress(storage), { type: "skip", id: "b1" }),
      storage,
    );
    expect(loadBrandScores(storage)).toEqual(scores);
  });

  it.each([
    ["nothing stored", null],
    ["broken JSON", "{oops"],
    ["another version", JSON.stringify({ version: 2, brandScores: { a: 1 } })],
    ["scores not an object", JSON.stringify({ version: 1, brandScores: [1] })],
  ])("%s → no scores, no error", (_, raw) => {
    const storage = memoryStorage();
    if (raw !== null) storage.setItem(FEED_SESSION_STORAGE_KEY, raw);
    expect(loadBrandScores(storage)).toEqual({});
  });

  it("keeps only finite numbers; data saved before scores existed reads fine", () => {
    const storage = memoryStorage();
    storage.setItem(
      FEED_SESSION_STORAGE_KEY,
      JSON.stringify({
        version: 1,
        viewedIds: ["x"],
        brandScores: { a: 1.5, b: "2", c: null },
      }),
    );
    expect(loadBrandScores(storage)).toEqual({ a: 1.5 });
    const old = memoryStorage();
    old.setItem(
      FEED_SESSION_STORAGE_KEY,
      JSON.stringify({ version: 1, viewedIds: ["x"] }),
    );
    expect(loadBrandScores(old)).toEqual({});
    expect(loadFeedProgress(old).viewedIds).toEqual(["x"]);
  });

  it("a blocked storage never throws", () => {
    expect(() => saveBrandScores({ a: 1 }, brokenStorage())).not.toThrow();
    expect(loadBrandScores(brokenStorage())).toEqual({});
    expect(loadBrandScores(undefined)).toEqual({});
  });
});
