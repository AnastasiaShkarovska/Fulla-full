import { describe, expect, it } from "vitest";
import examples from "./categories.examples.json";
import {
  CATEGORY_KEYS,
  categoryOf,
  guessCategory,
  isCategory,
} from "./categories";
import { categoryLabels } from "./messages.uk";

describe("category list (ADR-0019)", () => {
  it("has the 13 keys in display order, each with its Ukrainian name", () => {
    expect(CATEGORY_KEYS).toHaveLength(13);
    expect(CATEGORY_KEYS[0]).toBe("tops");
    expect(CATEGORY_KEYS[CATEGORY_KEYS.length - 1]).toBe("other");
    expect(CATEGORY_KEYS.map((key) => categoryLabels[key])).toEqual([
      "Футболки й топи",
      "Сорочки й блузи",
      "Светри, худі й світшоти",
      "Сукні",
      "Спідниці",
      "Штани й джинси",
      "Шорти",
      "Піджаки й жакети",
      "Верхній одяг (пальта, куртки)",
      "Костюми й комплекти",
      "Комбінезони",
      "Білизна й домашній одяг",
      "Інше",
    ]);
  });

  it("knows only the keys of the list", () => {
    expect(isCategory("dresses")).toBe(true);
    expect(isCategory("Dresses")).toBe(false);
    expect(isCategory("hats")).toBe(false);
  });

  it("treats a card without a category as «Інше»", () => {
    expect(categoryOf({})).toBe("other");
    expect(categoryOf({ category: "skirts" })).toBe("skirts");
  });
});

describe("guessCategory: the same examples as the backend's CategoryClassifierTest", () => {
  it.each(examples.names)("$name → $category", ({ name, category }) => {
    expect(guessCategory(name)).toBe(category);
  });

  it("finds a word in any case, also inside Cyrillic text", () => {
    for (const name of ["Сукня", "сукні", "СУКНЮ", "сукнею", "суконь"]) {
      expect(guessCategory(name)).toBe("dresses");
    }
    expect(guessCategory("Стопа")).toBe("other");
  });
});
