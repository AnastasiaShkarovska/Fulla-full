import { describe, expect, it } from "vitest";
import {
  FIRST_ROW,
  K_NEW,
  NEW_BRAND_DAYS,
  brandOrderSeed,
  brandStatsByKey,
  brandWeight,
  orderBrands,
  type BrandStats,
} from "./brandOrder";

const NOW = Date.parse("2026-12-02T12:00:00Z");
const DAY = 24 * 60 * 60 * 1000;
const RUNS = 1000;

const OLD = new Date(NOW - 200 * DAY).toISOString();
const old = (clicks30d = 0): BrandStats => ({ clicks30d, firstSeenAt: OLD });

function brands(n: number): { key: string; label: string }[] {
  return Array.from({ length: n }, (_, i) => {
    const key = `brand-${String(i).padStart(2, "0")}`;
    return { key, label: key };
  });
}

/** How often (out of RUNS fixed seeds 1…RUNS) the brand lands in the first `top` places. */
function topShare(
  options: readonly { key: string }[],
  stats: ReadonlyMap<string, BrandStats>,
  key: string,
  top: number,
): number {
  let hits = 0;
  for (let seed = 1; seed <= RUNS; seed++) {
    const order = orderBrands(options, stats, seed, NOW);
    if (order.slice(0, top).some((o) => o.key === key)) hits++;
  }
  return hits / RUNS;
}

describe("brandWeight", () => {
  it("is 1 for an old brand without clicks and for a brand without stats", () => {
    expect(brandWeight(old(), NOW)).toBe(1);
    expect(brandWeight(undefined, NOW)).toBe(1);
  });

  it("grows with clicks, flattened by ln", () => {
    const w10 = brandWeight(old(10), NOW);
    const w100 = brandWeight(old(100), NOW);
    const w1000 = brandWeight(old(1000), NOW);
    expect(w10).toBeGreaterThan(1);
    expect(w100).toBeGreaterThan(w10);
    // ten times the clicks is far from ten times the weight
    expect(w1000 / w100).toBeLessThan(2);
  });

  it("gives a newcomer bonus that falls to 0 after NEW_BRAND_DAYS days", () => {
    const seen = (days: number) => ({
      clicks30d: 0,
      firstSeenAt: new Date(NOW - days * DAY).toISOString(),
    });
    expect(brandWeight(seen(0), NOW)).toBeCloseTo(1 + K_NEW);
    expect(brandWeight(seen(NEW_BRAND_DAYS / 2), NOW)).toBeCloseTo(
      1 + K_NEW / 2,
    );
    expect(brandWeight(seen(NEW_BRAND_DAYS), NOW)).toBe(1);
    expect(brandWeight(seen(30), NOW)).toBe(1);
    // a firstSeenAt a little in the future (clock skew) gives no more than the full bonus
    expect(brandWeight(seen(-1), NOW)).toBeCloseTo(1 + K_NEW);
  });

  it("ignores a missing or unparsable firstSeenAt", () => {
    expect(brandWeight({ clicks30d: 0, firstSeenAt: null }, NOW)).toBe(1);
    expect(brandWeight({ clicks30d: 0, firstSeenAt: "вчора" }, NOW)).toBe(1);
  });
});

describe("brandStatsByKey", () => {
  it("reads clicks30d and firstSeenAt; missing fields are 0 clicks, not new", () => {
    const stats = brandStatsByKey([
      {
        key: "a",
        name: "A",
        logoUrl: null,
        productCount: 1,
        clicks30d: 5,
        firstSeenAt: OLD,
      },
      { key: "b", name: "B", logoUrl: null, productCount: 1 },
    ]);
    expect(stats.get("a")).toEqual({ clicks30d: 5, firstSeenAt: OLD });
    expect(stats.get("b")).toEqual({ clicks30d: 0, firstSeenAt: null });
  });
});

describe("orderBrands", () => {
  it("loses nothing and repeats nothing", () => {
    const options = brands(25);
    const stats = new Map(options.map((o, i) => [o.key, old(i * 3)]));
    for (let seed = 1; seed <= 200; seed++) {
      const order = orderBrands(options, stats, seed, NOW);
      expect(order).toHaveLength(options.length);
      expect(new Set(order.map((o) => o.key)).size).toBe(options.length);
      expect([...order].sort((a, b) => a.key.localeCompare(b.key))).toEqual(
        options,
      );
    }
  });

  it("gives the same order for the same seed and another one for another seed", () => {
    const options = brands(20);
    const stats = new Map(options.map((o, i) => [o.key, old(i)]));
    const a = orderBrands(options, stats, 42, NOW).map((o) => o.key);
    const b = orderBrands(options, stats, 42, NOW).map((o) => o.key);
    const c = orderBrands(options, stats, 43, NOW).map((o) => o.key);
    expect(b).toEqual(a);
    expect(c).not.toEqual(a);
  });

  it("does not change the input", () => {
    const options = brands(10);
    const copy = [...options];
    orderBrands(options, new Map(), 7, NOW);
    expect(options).toEqual(copy);
  });

  it("puts a new brand in the top third more often than an old brand without clicks", () => {
    const options = brands(12);
    const stats = new Map(options.map((o) => [o.key, old()]));
    stats.set("brand-05", {
      clicks30d: 0,
      firstSeenAt: new Date(NOW - 1 * DAY).toISOString(),
    });
    const top = options.length / 3;
    const fresh = topShare(options, stats, "brand-05", top);
    const stale = topShare(options, stats, "brand-06", top);
    expect(fresh).toBeGreaterThan(stale + 0.2);
  });

  it("puts a popular brand in the top third more often than one without clicks", () => {
    const options = brands(12);
    const stats = new Map(options.map((o) => [o.key, old()]));
    stats.set("brand-09", old(80));
    const top = options.length / 3;
    const popular = topShare(options, stats, "brand-09", top);
    const quiet = topShare(options, stats, "brand-02", top);
    expect(popular).toBeGreaterThan(quiet + 0.3);
  });

  it("puts a brand with 0 clicks in the first row at least sometimes, even among popular ones", () => {
    const options = brands(12);
    // Half the brands are very popular; brand-11 has no clicks and is old.
    const stats = new Map(
      options.map((o, i) => [o.key, i < 6 ? old(500) : old()]),
    );
    const share = topShare(options, stats, "brand-11", FIRST_ROW);
    expect(share).toBeGreaterThan(0);
  });

  it("keeps one place of the first row for a brand of the lower half by weight", () => {
    const options = brands(12);
    const stats = new Map(
      options.map((o, i) => [o.key, i < 6 ? old(500) : old()]),
    );
    const quiet = new Set(options.slice(6).map((o) => o.key));
    for (let seed = 1; seed <= RUNS; seed++) {
      const firstRow = orderBrands(options, stats, seed, NOW).slice(
        0,
        FIRST_ROW,
      );
      expect(firstRow.some((o) => quiet.has(o.key))).toBe(true);
    }
  });

  it("changes nothing for discovery when all brands fit into the first row", () => {
    const options = brands(FIRST_ROW);
    const stats = new Map(options.map((o, i) => [o.key, old(i * 100)]));
    const order = orderBrands(options, stats, 3, NOW);
    expect(order).toHaveLength(FIRST_ROW);
  });

  it("orders brands without stats as weight 1 (a shuffle of the whole list)", () => {
    const options = brands(8);
    const order = orderBrands(options, new Map(), 5, NOW);
    expect(order).toHaveLength(8);
    expect(new Set(order.map((o) => o.key)).size).toBe(8);
  });

  it("returns an empty list for no brands", () => {
    expect(orderBrands([], new Map(), 1, NOW)).toEqual([]);
  });
});

describe("brandOrderSeed", () => {
  function memoryStorage(): Pick<Storage, "getItem" | "setItem"> {
    const data = new Map<string, string>();
    return {
      getItem: (key) => data.get(key) ?? null,
      setItem: (key, value) => {
        data.set(key, value);
      },
    };
  }

  it("keeps the seed for the visit (the same storage)", () => {
    const storage = memoryStorage();
    const first = brandOrderSeed(storage, () => 123);
    const second = brandOrderSeed(storage, () => 456);
    expect(first).toBe(123);
    expect(second).toBe(123);
  });

  it("a new visit (new storage) gets a new seed", () => {
    expect(brandOrderSeed(memoryStorage(), () => 1)).toBe(1);
    expect(brandOrderSeed(memoryStorage(), () => 2)).toBe(2);
  });

  it("works without storage or with a storage that throws", () => {
    expect(brandOrderSeed(null, () => 9)).toBe(9);
    const broken = {
      getItem: () => {
        throw new Error("blocked");
      },
      setItem: () => {
        throw new Error("blocked");
      },
    };
    expect(brandOrderSeed(broken, () => 10)).toBe(10);
  });

  it("ignores a stored value that is not a number", () => {
    const storage = memoryStorage();
    storage.setItem("fulla.brandOrder.seed", "abc");
    expect(brandOrderSeed(storage, () => 77)).toBe(77);
  });
});
