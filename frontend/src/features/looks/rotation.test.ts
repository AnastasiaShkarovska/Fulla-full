import { describe, expect, it } from "vitest";
import type { FeedCard, ProductCategory } from "../../api/types";
import { COLLECTION_THEMES, type CollectionTheme } from "../feed/feedRules";
import { fitsTheme } from "./outfit";
import {
  activeLooks,
  featuredCategories,
  hashString,
  inDates,
  LOOK_PERIOD_DAYS,
  lookCover,
  lookItems,
  period,
  seasonOfUtc,
  seededShuffle,
} from "./rotation";

const DAY = 86_400_000;
/** 2027-03-02 12:00 UTC: day 20879, the middle of period 6959 (spring). */
const BASE = Date.UTC(2027, 2, 2, 12);
const at = (days: number) => new Date(BASE + days * DAY);
/** A date in the period `n` periods after BASE's. */
const inPeriod = (n: number) => at(n * LOOK_PERIOD_DAYS);

let next = 0;
function card(extra: Partial<FeedCard> & { name: string }): FeedCard {
  next += 1;
  return {
    id: `c${next}`,
    brandName: `Brand ${next % 5}`,
    priceUah: 1000 + next,
    photoUrl: `https://img.example/${next}.jpg`,
    productUrl: `https://b.example/${next}`,
    brandStoreCities: [],
    ...extra,
  } as FeedCard;
}
const colored = (name: string, color: string, category: ProductCategory) =>
  card({ name, category, colors: [{ name: color, hex: null }] });

/** A catalogue where many all-year looks have things. */
const CATALOGUE: FeedCard[] = [
  ...Array.from({ length: 4 }, () => colored("Сорочка", "бежевий", "shirts")),
  ...Array.from({ length: 4 }, () => colored("Брюки", "чорний", "trousers")),
  ...Array.from({ length: 4 }, () =>
    colored("Сукня атласна", "червоний", "dresses"),
  ),
  ...Array.from({ length: 4 }, () => colored("Жакет", "сірий", "jackets")),
  ...Array.from({ length: 4 }, () => colored("Джинси", "синій", "trousers")),
  ...Array.from({ length: 4 }, () => colored("Худі", "білий", "tops")),
  ...Array.from({ length: 4 }, () => colored("Костюм", "молочний", "suits")),
];
const keys = (themes: readonly CollectionTheme[]) => themes.map((t) => t.key);
const theme = (key: string) => COLLECTION_THEMES.find((t) => t.key === key)!;

describe("the period: floor(UTC days / 3), the same everywhere", () => {
  it("changes every 3 UTC days", () => {
    const start = Date.UTC(2027, 2, 2); // day 20879 = 3 × 6959 + 2: the period's last day
    expect(period(new Date(start))).toBe(6959);
    expect(period(new Date(start + DAY - 1))).toBe(6959);
    expect(period(new Date(start + DAY))).toBe(6960);
    expect(period(new Date(start + 3 * DAY + DAY))).toBe(6961);
  });

  it("seededShuffle: the same seed the same order; another seed another; nothing lost", () => {
    const items = Array.from({ length: 20 }, (_, i) => i);
    expect(seededShuffle(items, "a")).toEqual(seededShuffle(items, "a"));
    expect(seededShuffle(items, "a")).not.toEqual(seededShuffle(items, "b"));
    expect([...seededShuffle(items, "a")].sort((x, y) => x - y)).toEqual(items);
    expect(items[0]).toBe(0);
    expect(hashString("looks:1")).toBe(hashString("looks:1"));
  });
});

describe("activeLooks", () => {
  it("one period: the same result for everyone (any hour, any call)", () => {
    const first = keys(activeLooks(at(0), "SPRING", CATALOGUE));
    expect(first.length).toBeGreaterThan(4);
    expect(
      keys(activeLooks(new Date(BASE + 6 * 3_600_000), "SPRING", CATALOGUE)),
    ).toEqual(first);
    expect(keys(activeLooks(at(0), "SPRING", [...CATALOGUE]))).toEqual(first);
  });

  it("the next period: another order, never the same first look", () => {
    const orders = Array.from({ length: 10 }, (_, n) =>
      keys(activeLooks(inPeriod(n), "SPRING", CATALOGUE)),
    );
    for (let n = 1; n < orders.length; n++) {
      expect(orders[n]).not.toEqual(orders[n - 1]);
      expect(orders[n]![0]).not.toBe(orders[n - 1]![0]);
      // The previous period's first 4 go to the end while there are others.
      expect(orders[n]!.slice(0, 4)).not.toContain(orders[n - 1]![0]);
    }
  });

  it("two looks only: still never the same first one two periods in a row", () => {
    const two = [theme("beige"), theme("allBlack")];
    const firsts = Array.from(
      { length: 8 },
      (_, n) => activeLooks(inPeriod(n), "SPRING", CATALOGUE, two)[0]!.key,
    );
    for (let n = 1; n < firsts.length; n++)
      expect(firsts[n]).not.toBe(firsts[n - 1]);
  });

  it("a look without ≥ 3 things is not shown", () => {
    const shown = keys(activeLooks(at(0), "SPRING", CATALOGUE));
    expect(shown).not.toContain("linen");
    expect(shown).not.toContain("trench");
    const twoBeige = CATALOGUE.slice(0, 2);
    expect(
      keys(activeLooks(at(0), "SPRING", twoBeige, [theme("beige")])),
    ).toEqual([]);
    expect(
      keys(
        activeLooks(at(0), "SPRING", CATALOGUE.slice(0, 3), [theme("beige")]),
      ),
    ).toEqual(["beige"]);
  });

  it("only the season's looks and the all-year ones", () => {
    const coats = Array.from({ length: 4 }, () =>
      colored("Пальто", "чорний", "outerwear"),
    );
    const cards = [...CATALOGUE, ...coats];
    expect(keys(activeLooks(at(0), "SPRING", cards))).not.toContain("warm");
    expect(keys(activeLooks(at(0), "WINTER", cards))).toContain("warm");
    expect(seasonOfUtc(new Date(Date.UTC(2027, 0, 15)))).toBe("WINTER");
  });

  it("holiday looks only in their dates (New Year across the year's end)", () => {
    const red = Array.from({ length: 4 }, () =>
      colored("Сукня", "червоний", "dresses"),
    );
    const cards = [...CATALOGUE, ...red];
    const day = (m: number, d: number, y = 2027) =>
      new Date(Date.UTC(y, m - 1, d, 12));
    const shownOn = (date: Date) =>
      keys(activeLooks(date, seasonOfUtc(date), cards));
    expect(shownOn(day(2, 1))).toContain("valentine");
    expect(shownOn(day(2, 14))).toContain("valentine");
    expect(shownOn(day(2, 15))).not.toContain("valentine");
    expect(shownOn(day(1, 31))).not.toContain("valentine");
    expect(shownOn(day(12, 1, 2026))).toContain("newYear");
    expect(shownOn(day(12, 31, 2026))).toContain("newYear");
    expect(shownOn(day(1, 1))).toContain("newYear");
    expect(shownOn(day(1, 2))).not.toContain("newYear");
    expect(shownOn(day(11, 30, 2026))).not.toContain("newYear");
    expect(inDates(theme("date"), day(7, 7))).toBe(true);
  });
});

describe("lookCover and lookItems", () => {
  const beige = theme("beige");
  const things = Array.from({ length: 10 }, (_, i) =>
    colored(`Сорочка ${i}`, "бежевий", i % 2 === 0 ? "shirts" : "trousers"),
  );

  it("one period: the same cover; the next: another cover, always a fitting thing", () => {
    const covers = Array.from(
      { length: 12 },
      (_, n) => lookCover(beige, inPeriod(n), things)!.id,
    );
    expect(lookCover(beige, at(0), things)!.id).toBe(covers[0]);
    expect(lookCover(beige, new Date(BASE + 3_600_000), things)!.id).toBe(
      covers[0],
    );
    for (let n = 1; n < covers.length; n++)
      expect(covers[n]).not.toBe(covers[n - 1]);
    expect(new Set(covers).size).toBeGreaterThan(2);
    for (const id of covers) {
      expect(
        fitsTheme(
          things.find((c) => c.id === id)!,
          beige,
        ),
      ).toBe(true);
    }
  });

  it("no thing with a photo: no cover", () => {
    const noPhotos = things.map((c) => ({ ...c, photoUrl: "" }));
    expect(lookCover(beige, at(0), noPhotos)).toBeNull();
  });

  it("the things: an outfit first, the order seeded by the theme and the period", () => {
    const now = lookItems(beige, at(0), things);
    expect(lookItems(beige, at(0), things).map((c) => c.id)).toEqual(
      now.map((c) => c.id),
    );
    expect(now).toHaveLength(things.length);
    const orders = Array.from({ length: 6 }, (_, n) =>
      lookItems(beige, inPeriod(n), things)
        .map((c) => c.id)
        .join(),
    );
    expect(new Set(orders).size).toBeGreaterThan(1);
    expect(lookItems(theme("linen"), at(0), things)).toEqual([]);
  });
});

describe("featuredCategories", () => {
  const all: ProductCategory[] = [
    "dresses",
    "tops",
    "shirts",
    "trousers",
    "knitwear",
    "outerwear",
    "skirts",
    "jackets",
    "suits",
    "shorts",
  ];
  const popularity = {
    dresses: 90,
    tops: 70,
    shirts: 50,
    trousers: 10,
    skirts: 5,
  };

  it("half the most popular, half seeded by the period from the rest", () => {
    const now = featuredCategories(at(0), popularity, all);
    expect(now).toHaveLength(6);
    expect(now.slice(0, 3)).toEqual(["dresses", "tops", "shirts"]);
    expect(new Set(now).size).toBe(6);
    expect(featuredCategories(at(0), popularity, all)).toEqual(now);
    const rests = Array.from({ length: 6 }, (_, n) =>
      featuredCategories(inPeriod(n), popularity, all).slice(3).join(),
    );
    expect(new Set(rests).size).toBeGreaterThan(1);
  });
});
