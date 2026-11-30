import { describe, expect, it } from "vitest";
import { arrangeFeed, shuffle, shuffleByBrand } from "./shuffle";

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

const ids = (cards: readonly { id: string }[]) => cards.map((c) => c.id);

/** 3 brands: A ×4, B ×3, C ×2. */
const feed = [
  ...["a1", "a2", "a3", "a4"].map((id) => ({ id, brandName: "A" })),
  ...["b1", "b2", "b3"].map((id) => ({ id, brandName: "B" })),
  ...["c1", "c2"].map((id) => ({ id, brandName: "C" })),
];

describe("shuffle (Fisher–Yates)", () => {
  it("keeps every item exactly once and does not change the input", () => {
    const input = Array.from({ length: 20 }, (_, i) => i);
    const result = shuffle(input, seeded(1));
    expect([...result].sort((a, b) => a - b)).toEqual(input);
    expect(input).toEqual(Array.from({ length: 20 }, (_, i) => i));
  });

  it("gives different orders in different runs", () => {
    const input = Array.from({ length: 20 }, (_, i) => i);
    expect(shuffle(input, seeded(1))).not.toEqual(shuffle(input, seeded(2)));
  });

  it("is the same for the same random numbers", () => {
    const input = Array.from({ length: 20 }, (_, i) => i);
    expect(shuffle(input, seeded(7))).toEqual(shuffle(input, seeded(7)));
  });
});

describe("shuffleByBrand", () => {
  it("returns the same cards without losses or duplicates", () => {
    for (let seed = 1; seed <= 20; seed++) {
      const result = shuffleByBrand(feed, seeded(seed));
      expect(result).toHaveLength(feed.length);
      expect(new Set(ids(result))).toEqual(new Set(ids(feed)));
    }
  });

  it("can start with a different card in different runs", () => {
    const firsts = new Set(
      Array.from(
        { length: 20 },
        (_, seed) => shuffleByBrand(feed, seeded(seed + 1))[0]?.id,
      ),
    );
    expect(firsts.size).toBeGreaterThan(1);
  });

  it("mixes brands: no brand twice in a row while others still have cards", () => {
    for (let seed = 1; seed <= 20; seed++) {
      const brands = shuffleByBrand(feed, seeded(seed)).map((c) => c.brandName);
      // Rounds of 3, 3 and 2 brands, then A's last card: only the end may repeat.
      for (let i = 1; i < 8; i++) expect(brands[i]).not.toBe(brands[i - 1]);
    }
  });

  it("groups brands like the filters: «MINT» and «Mint» are one brand", () => {
    const cards = [
      { id: "m1", brandName: "MINT" },
      { id: "m2", brandName: "Mint" },
      { id: "g1", brandName: "Gunia" },
    ];
    for (let seed = 1; seed <= 20; seed++) {
      const order = ids(shuffleByBrand(cards, seeded(seed)));
      // Two brands: Gunia is dealt in the first round, between or before the Mint cards.
      expect(order.indexOf("g1")).toBeLessThan(2);
    }
  });

  it("handles an empty feed", () => {
    expect(shuffleByBrand([], seeded(1))).toEqual([]);
  });
});

describe("arrangeFeed (a refetch keeps the order)", () => {
  it("with no previous order shuffles everything", () => {
    const result = arrangeFeed([], feed, seeded(3));
    expect(new Set(ids(result))).toEqual(new Set(ids(feed)));
  });

  it("keeps cards in place, uses their fresh data and appends new ones", () => {
    const first = arrangeFeed([], feed, seeded(3));
    const refetched = [
      ...feed.filter((c) => c.id !== "b2").map((c) => ({ ...c, fresh: true })),
      { id: "d1", brandName: "D", fresh: true },
    ];
    const second = arrangeFeed(first, refetched, seeded(99));

    expect(ids(second)).toEqual([
      ...ids(first).filter((id) => id !== "b2"),
      "d1",
    ]);
    expect(second.every((c) => c.fresh)).toBe(true);
  });
});
