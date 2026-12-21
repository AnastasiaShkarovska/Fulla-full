import { describe, expect, it } from "vitest";
import type { ProductCategory } from "../api/types";
import type { Season } from "../features/feed/feedRules";
import examples from "./seasons.examples.json";
import {
  SEASON_RULES,
  inSeasons,
  seasonCounts,
  seasonScore,
  seasonsOf,
  type SeasonCard,
} from "./seasons";

/**
 * The «Сезон» filter on real cards (shared/seasons.examples.json, shared with SeasonClothesTest)
 * and its rules (shared/seasonRules.json).
 */
type Example = SeasonCard & { brand: string; seasons: Season[] };

const cards = examples.cards as unknown as Example[];

/** The share of examples that must come out exactly right. */
const MIN_ACCURACY = 0.9;

const same = (a: readonly Season[], b: readonly Season[]) =>
  [...a].sort().join() === [...b].sort().join();

describe("seasonsOf on the shared examples", () => {
  it("gets at least 90% of 40+ real cards exactly right", () => {
    expect(cards.length).toBeGreaterThanOrEqual(40);
    const misses = cards.filter((card) => !same(seasonsOf(card), card.seasons));
    const accuracy = (cards.length - misses.length) / cards.length;
    // The report: the accuracy and every miss with its points, to tune seasonRules.json by.
    console.info(
      `seasons: ${cards.length - misses.length}/${cards.length} exact (${Math.round(accuracy * 100)}%)\n` +
        misses
          .map(
            (card) =>
              `  ✗ ${card.name}: expected ${card.seasons.join(",")}, got ${seasonsOf(card).join(",")} ` +
              JSON.stringify(seasonScore(card).points),
          )
          .join("\n"),
    );
    expect(accuracy).toBeGreaterThanOrEqual(MIN_ACCURACY);
    // The same misses as the server (SeasonClothesTest.theSameMissesAsTheFrontend).
    expect(misses.map((card) => card.name)).toEqual([
      "Жіноча сіра сорочка",
      "Bali жіночий комбінезон база довгий рукав Наомі чорний",
      "Чорний корсет-баска із екошкіри",
    ]);
  });

  it("keeps «Боді в'язаний сірий» and «Чоловіча вишиванка біла» out of winter", () => {
    const body = cards.find((card) => card.name === "Боді в'язаний сірий");
    const vyshyvanka = cards.find(
      (card) => card.name === "Чоловіча вишиванка біла",
    );
    expect(body && seasonsOf(body)).toEqual(["SPRING", "SUMMER"]);
    expect(vyshyvanka && seasonsOf(vyshyvanka)).toEqual([
      "SPRING",
      "SUMMER",
      "AUTUMN",
    ]);
    expect(inSeasons(body!, ["WINTER"])).toBe(false);
    expect(inSeasons(vyshyvanka!, ["WINTER"])).toBe(false);
  });

  it.each([
    ["Боді в'язаний сірий", ["SPRING", "SUMMER"]],
    ["Чоловіча вишиванка біла", ["SPRING", "SUMMER", "AUTUMN"]],
    ["Светр коса", ["WINTER", "AUTUMN"]],
    ["Жіночий пуховик бежевий", ["WINTER"]],
    ["Квадратний тренч", ["SPRING", "AUTUMN"]],
    ["Сукня міні з льону чорний", ["SUMMER"]],
    ["Чорна трикотажна сукня міді на запа́х", ["WINTER", "AUTUMN"]],
    ["Топ сатиновий на бретелях чорний", ["SUMMER"]],
  ] as const)("the tricky case «%s» → %j", (name, expected) => {
    const card = cards.find((item) => item.name === name);
    expect(card?.seasons).toEqual([...expected].sort(byYear));
    expect(card && seasonsOf(card)).toEqual([...expected].sort(byYear));
  });
});

const YEAR: readonly Season[] = ["WINTER", "SPRING", "SUMMER", "AUTUMN"];
function byYear(a: Season, b: Season) {
  return YEAR.indexOf(a) - YEAR.indexOf(b);
}

const card = (
  name: string,
  category: ProductCategory,
  material?: string,
  description?: string,
): SeasonCard => ({ name, category, material, description });

describe("the season rules", () => {
  it("knitted + long sleeves is autumn/winter, knitted + sleeveless is spring/summer", () => {
    expect(
      seasonsOf(card("Сукня в'язана з довгим рукавом", "dresses")),
    ).toEqual(["WINTER", "AUTUMN"]);
    const sleeveless = seasonsOf(card("Топ в'язаний без рукавів", "tops"));
    expect(sleeveless).toContain("SUMMER");
    expect(sleeveless).not.toContain("WINTER");
    expect(sleeveless).not.toContain("AUTUMN");
  });

  it("a summer stop sign keeps winter out, unless the brand itself says winter", () => {
    const shorts = card("Шорти утеплені вовняні", "shorts");
    expect(seasonScore(shorts).points.WINTER).toBeGreaterThanOrEqual(
      SEASON_RULES.threshold,
    );
    expect(seasonScore(shorts).summerStop).toBe(true);
    expect(seasonsOf(shorts)).not.toContain("WINTER");
    expect(seasonsOf({ ...shorts, description: "Пора року: Зима" })).toContain(
      "WINTER",
    );
  });

  it("the brand's own season is always kept; a collection code is only a hint", () => {
    expect(
      seasonsOf(card("Футболка", "tops", "100% Бавовна", "Пора року: Осінь")),
    ).toEqual(["SPRING", "SUMMER", "AUTUMN"]);
    expect(
      seasonsOf(card("Футболка", "tops", "100% Бавовна", "Сезон: FW24")),
    ).toEqual(["SPRING", "SUMMER"]);
  });

  it("type words count in the name only: «поєднується з шортами» in a description is not shorts", () => {
    const coat = card(
      "Пальто вовняне",
      "outerwear",
      undefined,
      "Легко поєднується з шортами та сукнями.",
    );
    expect(seasonScore(coat).summerStop).toBe(false);
    expect(seasonsOf(coat)).toContain("WINTER");
  });

  it("words match at the start of a word; «!» ends the word", () => {
    // «вовн» is wool, never the middle of «бавовна»; «драп!» is the cloth, not «драпірування».
    expect(seasonsOf(card("Сукня бавовняна", "dresses"))).not.toContain(
      "WINTER",
    );
    expect(
      seasonScore(card("Сукня з драпіруванням", "dresses")).points.WINTER,
    ).toBe(0);
  });

  it("a card without signs gets the fallback, never winter", () => {
    expect(seasonsOf(card("Штани прямі", "trousers"))).toEqual(
      SEASON_RULES.fallback,
    );
    expect(SEASON_RULES.fallback).not.toContain("WINTER");
  });

  it("counts a card in each of its seasons", () => {
    expect(
      seasonCounts([
        card("Пуховик", "outerwear"),
        card("Тренч", "outerwear"),
        card("Штани", "trousers"),
      ]),
    ).toEqual({ WINTER: 1, SPRING: 2, SUMMER: 1, AUTUMN: 2 });
  });
});
