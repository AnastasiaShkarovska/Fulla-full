import { describe, expect, it } from "vitest";
import type { FeedCard, ProductCategory } from "../../api/types";
import { memoryStorage } from "../../shared/testStorage";
import { EMPTY_STYLE } from "../../shared/style/stylePreferences";
import { brandKey } from "../catalog/catalog";
import { NO_SCORES } from "./brandAffinity";
import { buildCollection, outfitAround, slotOf } from "./feedCollections";
import { COLLECTION_THEMES, FEED_RULES } from "./feedRules";
import {
  isNew,
  NO_POPULARITY,
  noveltyFactor,
  popularityFactor,
  popularityFrom,
} from "./freshness";
import { emptyProgress, feedReducer } from "./queue";
import { inGroup, seasonalFactor, seasonOf } from "./season";
import { loadFeedProgress, mergeViewed, saveFeedProgress } from "./session";
import {
  arrangeSmartDeck,
  cardWeight,
  type DeckEntry,
  type RankContext,
} from "./smartDeck";
import {
  EMPTY_MEMORY,
  recordSwipe,
  similarSkipFactor,
  surpriseDue,
  type SwipeMemory,
} from "./swipeMemory";
import { SEASON_CLOTHES } from "./feedRules";

/** A seeded random source (mulberry32): the same order in every run. */
function seeded(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const NOW = Date.parse("2026-12-11T12:00:00Z");
const DAY = 24 * 60 * 60 * 1000;

let next = 0;
function card(brandName: string, extra: Partial<FeedCard> = {}): FeedCard {
  next += 1;
  return {
    id: `${brandName}-${next}`,
    name: `Річ ${next}`,
    brandName,
    priceUah: 1000,
    photoUrl: "https://img.example/x.jpg",
    productUrl: "https://brand.example/x",
    category: "tops",
    ...extra,
  };
}

function many(brandName: string, count: number, extra: Partial<FeedCard> = {}) {
  return Array.from({ length: count }, () => card(brandName, extra));
}

/** A memory past the warm-up (decisions ≥ warmUpSwipes), nothing else. */
const WARM: SwipeMemory = { ...EMPTY_MEMORY, decisions: 100 };

function context(overrides: Partial<RankContext> = {}): RankContext {
  return {
    now: NOW,
    scores: NO_SCORES,
    prefs: EMPTY_STYLE,
    seasonal: { season: "WINTER", weather: null, rain: false },
    popularity: NO_POPULARITY,
    memory: WARM,
    ...overrides,
  };
}

function brandCounts(entries: readonly DeckEntry<FeedCard>[]) {
  const counts = new Map<string, number>();
  for (const entry of entries) {
    const key = brandKey(entry.card.brandName);
    counts.set(key, (counts.get(key) ?? 0) + 1);
  }
  return counts;
}

describe("1. fair visibility of brands in a window of 20", () => {
  // A big, much-liked brand with 100 cards and five small ones with 4 cards each.
  const cards = [
    ...many("Big", 100),
    ...["Small A", "Small B", "Small C", "Small D", "Small E"].flatMap((b) =>
      many(b, 4),
    ),
  ];
  const ctx = context({ scores: { big: 6 } });

  it.each([1, 2, 3, 4, 5, 6, 7, 8])(
    "every brand gets a place and none more than 30%% (seed %i)",
    (seed) => {
      const deck = arrangeSmartDeck(cards, ctx, { random: seeded(seed) });
      const window = deck.slice(0, FEED_RULES.windowSize);
      const counts = brandCounts(window);
      for (const brand of [
        "big",
        "small a",
        "small b",
        "small c",
        "small d",
        "small e",
      ]) {
        expect(counts.get(brand) ?? 0).toBeGreaterThanOrEqual(1);
      }
      expect(counts.get("big")).toBeLessThanOrEqual(
        Math.floor(FEED_RULES.windowSize * FEED_RULES.maxBrandShare),
      );
    },
  );

  it("more brands than places: those shown least come first in the next window", () => {
    const brands = Array.from({ length: 30 }, (_, i) => `Brand ${i}`);
    const deck = arrangeSmartDeck(
      brands.flatMap((b) => many(b, 2)),
      ctx,
      { random: seeded(3) },
    );
    const first = new Set(
      deck.slice(0, 20).map((e) => brandKey(e.card.brandName)),
    );
    const second = new Set(
      deck.slice(20, 40).map((e) => brandKey(e.card.brandName)),
    );
    expect(first.size).toBe(20);
    // All 30 brands were shown within two windows.
    expect(new Set([...first, ...second]).size).toBe(30);
  });

  it("never more than two cards of one brand in a row while others have cards", () => {
    const deck = arrangeSmartDeck(cards, ctx, { random: seeded(11) });
    const keys = deck.slice(0, 40).map((e) => brandKey(e.card.brandName));
    for (let i = 2; i < keys.length; i += 1) {
      const run = keys[i] === keys[i - 1] && keys[i] === keys[i - 2];
      const othersLeft = keys.slice(i).some((key) => key !== keys[i]);
      expect(run && othersLeft).toBe(false);
    }
  });

  it("the cards on screen keep their places", () => {
    const deck = arrangeSmartDeck(cards, ctx, {
      random: seeded(5),
      head: [cards[3]!.id, cards[104]!.id],
    });
    expect(deck.slice(0, 2).map((e) => e.card.id)).toEqual([
      cards[3]!.id,
      cards[104]!.id,
    ]);
    expect(deck).toHaveLength(cards.length);
  });
});

describe("2. exploration and exploitation", () => {
  const cards = ["A", "B", "C", "D", "E", "F"].flatMap((b) => many(b, 10));

  it("25% of a window is exploration after the warm-up", () => {
    const deck = arrangeSmartDeck(cards, context(), { random: seeded(1) });
    const window = deck.slice(0, FEED_RULES.windowSize);
    expect(window.filter((e) => e.kind === "explore")).toHaveLength(
      Math.round(FEED_RULES.windowSize * FEED_RULES.exploreShare),
    );
  });

  it("50% while fewer than 15 swipes were made", () => {
    const deck = arrangeSmartDeck(
      cards,
      context({ memory: { ...EMPTY_MEMORY, decisions: 14 } }),
      { random: seeded(1) },
    );
    expect(deck.slice(0, 20).filter((e) => e.kind === "explore")).toHaveLength(
      10,
    );
  });

  it("exploration prefers brands the buyer has not seen", () => {
    const memory: SwipeMemory = {
      ...WARM,
      seen: {
        brands: { a: 50, b: 50, c: 50, d: 50, e: 50 },
        colors: {},
        categories: { tops: 300 },
      },
    };
    let unseen = 0;
    let explored = 0;
    for (let seed = 1; seed <= 20; seed += 1) {
      const deck = arrangeSmartDeck(cards, context({ memory }), {
        random: seeded(seed),
      });
      for (const entry of deck.slice(0, 20)) {
        if (entry.kind !== "explore") continue;
        explored += 1;
        if (brandKey(entry.card.brandName) === "f") unseen += 1;
      }
    }
    // F is 1 brand of 6, but far more than 1/6 of the exploration places go to it.
    expect(unseen / explored).toBeGreaterThan(0.5);
  });

  it("«Новий бренд для тебе» only on exploration cards of an unseen brand", () => {
    const deck = arrangeSmartDeck(cards, context(), { random: seeded(2) });
    for (const entry of deck.slice(0, 20)) {
      if (entry.reasons.includes("newBrand")) {
        expect(entry.kind).not.toBe("use");
      }
    }
  });
});

describe("3. no repeats", () => {
  it("a swiped product stays out for 14 days, then comes back", () => {
    const storage = memoryStorage();
    let progress = feedReducer(emptyProgress, { type: "like", id: "liked" });
    progress = feedReducer(progress, { type: "skip", id: "skipped" });
    saveFeedProgress(progress, storage, NOW);

    expect(loadFeedProgress(storage, NOW + 13 * DAY).viewedIds).toEqual([
      "liked",
      "skipped",
    ]);
    expect(loadFeedProgress(storage, NOW + 14 * DAY).viewedIds).toEqual([]);
  });

  it("an ID stored before the dates counts from its first reading", () => {
    const storage = memoryStorage();
    storage.setItem(
      "fulla.feedSession.v1",
      JSON.stringify({ version: 1, viewedIds: ["old"] }),
    );
    expect(loadFeedProgress(storage, NOW).viewedIds).toEqual(["old"]);
    saveFeedProgress(
      feedReducer(emptyProgress, { type: "skip", id: "new" }),
      storage,
      NOW,
    );
    expect(loadFeedProgress(storage, NOW + 15 * DAY).viewedIds).toEqual([]);
  });

  it("the server's swipes are merged and the later date wins", () => {
    const storage = memoryStorage();
    saveFeedProgress(
      feedReducer(emptyProgress, { type: "skip", id: "a" }),
      storage,
      NOW - 10 * DAY,
    );
    const ids = mergeViewed(
      [
        { id: "a", at: NOW - DAY },
        { id: "b", at: NOW },
        { id: "expired", at: NOW - 20 * DAY },
      ],
      storage,
      NOW,
    );
    expect(ids.sort()).toEqual(["a", "b"]);
    // «a» is now dated a day ago: still out after 10 more days.
    expect(loadFeedProgress(storage, NOW + 10 * DAY).viewedIds).toContain("a");
  });

  it("after «Не сьогодні» similar cards weigh less for the next 30 cards", () => {
    const skipped = card("Mint", {
      category: "dresses",
      colors: [{ name: "бежевий", hex: null }],
    });
    const similar = card("MINT", {
      category: "dresses",
      colors: [{ name: "бежевий", hex: null }],
    });
    const otherColor = card("Mint", {
      category: "dresses",
      colors: [{ name: "чорний", hex: null }],
    });
    let memory = recordSwipe(WARM, skipped, "skip");
    expect(similarSkipFactor(similar, memory)).toBe(
      FEED_RULES.similarSkipFactor,
    );
    expect(similarSkipFactor(otherColor, memory)).toBe(1);
    expect(cardWeight(similar, context({ memory })).weight).toBeCloseTo(
      FEED_RULES.similarSkipFactor,
    );
    for (let i = 0; i < FEED_RULES.similarSkipCards - 1; i += 1) {
      memory = recordSwipe(memory, card("Other"), "like");
    }
    expect(similarSkipFactor(similar, memory)).toBe(
      FEED_RULES.similarSkipFactor,
    );
    memory = recordSwipe(memory, card("Other"), "like");
    expect(similarSkipFactor(similar, memory)).toBe(1);
  });

  it("one model in other colours at most once in 20 cards", () => {
    const colours = ["A", "B", "C", "D", "E"].flatMap((b) =>
      Array.from({ length: 3 }, () => card(b, { modelKey: `model-${b}` })),
    );
    const deck = arrangeSmartDeck(
      [...colours, ...["F", "G", "H", "I"].flatMap((b) => many(b, 30))],
      context(),
      { random: seeded(4) },
    );
    const lastAt = new Map<string, number>();
    // While other cards are left (at the very end only the colours may remain).
    deck.slice(0, 80).forEach((entry, index) => {
      const model = entry.card.modelKey;
      if (model === undefined) return;
      const before = lastAt.get(model);
      if (before !== undefined) {
        expect(index - before).toBeGreaterThanOrEqual(FEED_RULES.modelSpacing);
      }
      lastAt.set(model, index);
    });
  });
});

describe("4. season and weather", () => {
  it.each([
    ["2026-12-11", "WINTER"],
    ["2027-02-28", "WINTER"],
    ["2027-03-01", "SPRING"],
    ["2027-06-15", "SUMMER"],
    ["2027-10-01", "AUTUMN"],
  ])("%s is %s", (date, season) => {
    expect(seasonOf(new Date(`${date}T12:00:00`))).toBe(season);
  });

  it("the seasonal map: categories and words of the name", () => {
    expect(
      inGroup({ name: "Пальто", category: "outerwear" }, SEASON_CLOTHES.WINTER),
    ).toBe(true);
    expect(
      inGroup(
        { name: "Худі оверсайз", category: "tops" },
        SEASON_CLOTHES.WINTER,
      ),
    ).toBe(true);
    expect(
      inGroup(
        { name: "Сукня лляна", category: "dresses" },
        SEASON_CLOTHES.WINTER,
      ),
    ).toBe(false);
    expect(
      inGroup({ name: "Сукня", category: "dresses" }, SEASON_CLOTHES.SUMMER),
    ).toBe(true);
    expect(
      inGroup({ name: "Тренч", category: "outerwear" }, SEASON_CLOTHES.AUTUMN),
    ).toBe(true);
    expect(SEASON_CLOTHES.AUTUMN).toEqual(SEASON_CLOTHES.SPRING);
  });

  it("season ×seasonBoost, cold weather ×weatherBoost on top, «Для холодної погоди»", () => {
    const coat = { name: "Пуховик", category: "outerwear" as ProductCategory };
    const dress = { name: "Сукня", category: "dresses" as ProductCategory };
    const winter = { season: "WINTER" as const, weather: null, rain: false };
    expect(seasonalFactor(coat, winter)).toEqual({
      factor: FEED_RULES.seasonBoost,
      cold: false,
    });
    expect(seasonalFactor(dress, winter).factor).toBe(1);
    const cold = seasonalFactor(coat, { ...winter, weather: "COLD" });
    expect(cold.factor).toBeCloseTo(
      FEED_RULES.seasonBoost * FEED_RULES.weatherBoost,
    );
    expect(cold.cold).toBe(true);
    // Hot weather in summer lifts a dress; rain lifts outerwear.
    expect(
      seasonalFactor(dress, { season: "SUMMER", weather: "HOT", rain: false })
        .factor,
    ).toBeCloseTo(FEED_RULES.seasonBoost * FEED_RULES.weatherBoost);
    expect(
      seasonalFactor(
        { name: "Тренч", category: "jackets" },
        { season: "SUMMER", weather: "MILD", rain: true },
      ).factor,
    ).toBeCloseTo(FEED_RULES.weatherBoost);
  });
});

describe("season words", () => {
  it("a word counts only at the start of a word: «бавовняна» is not wool", () => {
    const cotton = card("A", {
      name: "Жіноча бавовняна футболка біла",
      category: "tops",
    });
    const wool = card("B", { name: "Вовняний светр", category: "tops" });
    expect(inGroup(cotton, { categories: [], words: ["вовн"] })).toBe(false);
    expect(inGroup(wool, { categories: [], words: ["вовн"] })).toBe(true);
  });
});

describe("5. new arrivals (ADR-0036: the server's isNew, by the first publication)", () => {
  const at = (daysAgo: number) => new Date(NOW - daysAgo * DAY).toISOString();
  /** A card first published `daysAgo` days ago, as the server sends it (14-day rule). */
  const firstPublished = (daysAgo: number) => ({
    isNew: daysAgo < 14,
    firstPublishedAt: at(daysAgo),
    newUntil: at(daysAgo - 14),
  });

  it("the boost falls linearly from ×1.5 at the first publication to ×1 at newUntil", () => {
    expect(noveltyFactor(firstPublished(0), NOW)).toBeCloseTo(
      FEED_RULES.newMaxBoost,
    );
    expect(noveltyFactor(firstPublished(7), NOW)).toBeCloseTo(
      1 + (FEED_RULES.newMaxBoost - 1) / 2,
    );
    expect(noveltyFactor(firstPublished(13), NOW)).toBeCloseTo(
      1 + (FEED_RULES.newMaxBoost - 1) / 14,
    );
    expect(noveltyFactor(firstPublished(14), NOW)).toBe(1);
    expect(noveltyFactor(firstPublished(30), NOW)).toBe(1);
    expect(noveltyFactor({}, NOW)).toBe(1);
  });

  it("«Новинка» is exactly the server's isNew: 14 days from the first publication", () => {
    expect(isNew(firstPublished(13.9), NOW)).toBe(true);
    expect(isNew(firstPublished(14), NOW)).toBe(false);
    expect(isNew({})).toBe(false);
    const fresh = card("A", firstPublished(1));
    expect(cardWeight(fresh, context()).reasons).toContain("new");
    const old = card("B", firstPublished(20));
    expect(cardWeight(old, context()).reasons).not.toContain("new");
  });

  it("a republished card is not «Новинка»: publishedAt alone never makes a card new", () => {
    // Republished an hour ago, first published three weeks ago.
    const republished = card("R", {
      publishedAt: at(1 / 24),
      ...firstPublished(21),
    });
    expect(isNew(republished, NOW)).toBe(false);
    expect(noveltyFactor(republished, NOW)).toBe(1);
    expect(cardWeight(republished, context()).reasons).not.toContain("new");
    // A card without the server's flag (old saved data) is never new, however fresh.
    const unknown = card("U", { publishedAt: at(0.1) });
    expect(cardWeight(unknown, context()).reasons).not.toContain("new");
  });

  it("a card stops being new at newUntil even while the page stays open", () => {
    const loaded = firstPublished(13.5);
    expect(isNew(loaded, NOW)).toBe(true);
    expect(isNew(loaded, NOW + DAY)).toBe(false);
  });
});

describe("6. popular now", () => {
  const items = Array.from({ length: 30 }, (_, i) => ({
    productId: `p${i}`,
    likes: 1000 - i * 30,
  }));

  it("never more than ×1.5, in proportion to the likes", () => {
    const popularity = popularityFrom(items);
    expect(popularityFactor("p0", popularity)).toBeCloseTo(
      FEED_RULES.popularMaxBoost,
    );
    for (const item of items) {
      expect(popularityFactor(item.productId, popularity)).toBeLessThanOrEqual(
        FEED_RULES.popularMaxBoost,
      );
    }
    expect(popularityFactor("unknown", popularity)).toBe(1);
  });

  it("«Популярне» on the top 10%", () => {
    const popularity = popularityFrom(items);
    expect([...popularity.top]).toEqual(["p0", "p1", "p2"]);
    expect(popularityFrom([]).top.size).toBe(0);
  });

  it("a hit brand still keeps to 30% of a window", () => {
    const hits = many("Hit", 60);
    const cards = [...hits, ...["A", "B", "C", "D"].flatMap((b) => many(b, 5))];
    const popularity = popularityFrom(
      hits.map((c) => ({ productId: c.id, likes: 500 })),
    );
    const deck = arrangeSmartDeck(cards, context({ popularity }), {
      random: seeded(9),
    });
    expect(brandCounts(deck.slice(0, 20)).get("hit")).toBeLessThanOrEqual(6);
  });
});

describe("7. fatigue: a surprise after 10 «Не сьогодні» in a row", () => {
  it("is due after 10 skips; any like resets the count", () => {
    let memory = WARM;
    for (let i = 0; i < 9; i += 1)
      memory = recordSwipe(memory, card("A"), "skip");
    expect(surpriseDue(memory)).toBe(false);
    memory = recordSwipe(memory, card("A"), "skip");
    expect(memory.skipStreak).toBe(10);
    expect(surpriseDue(memory)).toBe(true);
    memory = recordSwipe(memory, card("A"), "like");
    expect(memory.skipStreak).toBe(0);
    expect(surpriseDue(memory)).toBe(false);
  });

  it("the next card is the hit of all buyers", () => {
    const cards = ["A", "B", "C"].flatMap((b) => many(b, 10));
    const hit = cards[17]!;
    const memory = { ...WARM, skipStreak: 10 };
    const deck = arrangeSmartDeck(
      cards,
      context({
        memory,
        popularity: popularityFrom([
          { productId: hit.id, likes: 40 },
          { productId: cards[2]!.id, likes: 3 },
        ]),
      }),
      { random: seeded(1) },
    );
    expect(deck[0]).toMatchObject({ kind: "surprise", card: hit });
  });

  it("without likes: a card of a category the buyer has not seen", () => {
    const cards = [
      ...many("A", 10, { category: "tops" }),
      card("B", { category: "suits" }),
    ];
    const memory: SwipeMemory = {
      ...WARM,
      skipStreak: 10,
      seen: { brands: {}, colors: {}, categories: { tops: 40 } },
    };
    const deck = arrangeSmartDeck(cards, context({ memory }), {
      random: seeded(2),
    });
    expect(deck[0]!.kind).toBe("surprise");
    expect(deck[0]!.card.category).toBe("suits");
  });
});

describe("8. collections: one outfit", () => {
  const slots = (items: readonly FeedCard[]) => items.map((c) => slotOf(c));

  it("«верх + низ + накидка», never two of a kind, different brands first", () => {
    const queue = [
      card("A", {
        category: "dresses",
        name: "Сукня атласна",
        colors: [{ name: "чорний", hex: "#000000" }],
      }),
      card("B", {
        category: "dresses",
        name: "Сукня-фартух",
        colors: [{ name: "білий", hex: "#000000" }],
      }),
      card("C", {
        category: "skirts",
        name: "Спідниця атласна",
        colors: [{ name: "чорний", hex: "#000000" }],
      }),
      card("D", {
        category: "tops",
        name: "Футболка",
        colors: [{ name: "білий", hex: "#000000" }],
      }),
      card("E", {
        category: "knitwear",
        name: "Кардиган",
        colors: [{ name: "сірий", hex: "#000000" }],
      }),
    ];
    // Without a layer the dress makes no outfit: the skirt is the anchor.
    const withoutDressLayer = buildCollection(
      queue.filter((c) => c.brandName !== "E"),
      context(),
    );
    expect(slots(withoutDressLayer!.items)).toEqual(["top", "bottom"]);
    const outfit = buildCollection(queue, context());
    expect(outfit?.theme).toBe("date");
    const kinds = slots(outfit!.items);
    expect(new Set(kinds).size).toBe(kinds.length);
    expect(kinds.filter((k) => k === "dress").length).toBeLessThanOrEqual(1);
  });

  it("«сукня + накидка»; at most one accent colour", () => {
    const dress = card("A", {
      category: "dresses",
      name: "Сукня мереживна",
      colors: [{ name: "червоний", hex: "#000000" }],
    });
    const queue = [
      dress,
      card("B", {
        category: "jackets",
        name: "Жакет",
        colors: [{ name: "рожевий", hex: "#000000" }],
      }),
      card("C", {
        category: "jackets",
        name: "Жакет",
        colors: [{ name: "чорний", hex: "#000000" }],
      }),
    ];
    const outfit = outfitAround(dress, queue, COLLECTION_THEMES[0]!, () => 1);
    expect(outfit?.map((c) => c.brandName)).toEqual(["A", "C"]);
  });

  it("a women's thing never with a men's one", () => {
    const top = card("A", { category: "tops", name: "Жіночий топ" });
    const queue = [
      top,
      card("B", { category: "trousers", name: "Штани чоловічі" }),
      card("C", { category: "trousers", name: "Брюки" }),
    ];
    const outfit = outfitAround(top, queue, COLLECTION_THEMES[0]!, () => 1);
    expect(outfit?.map((c) => c.brandName)).toEqual(["A", "C"]);
  });

  it("none when nothing goes together", () => {
    const queue = [
      ...many("A", 5, { category: "dresses" }),
      ...many("B", 5, { category: "dresses" }),
      ...many("C", 5, { category: "home", name: "Плед" }),
    ];
    expect(buildCollection(queue, context())).toBeNull();
  });

  it("the looks go in turn in the rotation's order; «Тепло й стильно» only in winter", () => {
    const queue = ["A", "B", "C", "D"].flatMap((b) => [
      card(b, {
        category: "outerwear",
        name: "Пальто",
        colors: [{ name: "чорний", hex: "#000000" }],
      }),
      card(b, {
        category: "shirts",
        name: "Сорочка",
        colors: [{ name: "білий", hex: "#000000" }],
      }),
      card(b, {
        category: "trousers",
        name: "Брюки",
        colors: [{ name: "чорний", hex: "#000000" }],
      }),
    ]);
    const themesIn = (season: "SUMMER" | "WINTER") => {
      const ctx = context({
        seasonal: { season, weather: null, rain: false },
      });
      return Array.from(
        { length: 12 },
        (_, collections) =>
          buildCollection(queue, { ...ctx, memory: { ...WARM, collections } })
            ?.theme,
      );
    };
    const summer = themesIn("SUMMER");
    expect(summer).not.toContain("warm");
    expect(summer).toContain("office");
    expect(themesIn("WINTER")).toContain("warm");
  });
});

describe("10. performance", () => {
  it("draws a deck of 3000 cards quickly", () => {
    const cards = Array.from({ length: 60 }, (_, i) =>
      many(`Brand ${i}`, 50),
    ).flat();
    const start = performance.now();
    const deck = arrangeSmartDeck(cards, context(), { random: seeded(1) });
    expect(deck).toHaveLength(cards.length);
    expect(performance.now() - start).toBeLessThan(1000);
  });
});
