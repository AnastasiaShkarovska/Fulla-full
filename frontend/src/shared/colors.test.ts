import { describe, expect, it } from "vitest";
import examples from "./colors.examples.json";
import {
  BASE_COLORS,
  COLOR_GROUPS,
  COLOR_KEYS,
  colorKeyOf,
  colorsMatching,
  matchesColors,
  type ColorKey,
} from "./colors";

const card = (...names: string[]) => ({
  colors: names.map((name) => ({ name })),
});

describe("colorKeyOf: the same examples as the backend's ColorFamilyTest", () => {
  it.each(examples.names)("«$name» → $color", ({ name, color }) => {
    expect(colorKeyOf(name)).toBe(color);
  });

  it("every colour of the list has at least three examples", () => {
    for (const key of COLOR_KEYS) {
      const count = examples.names.filter((e) => e.color === key).length;
      expect(count, key).toBeGreaterThanOrEqual(3);
    }
  });
});

describe("the list", () => {
  it("9 base colours and 7 groups of shades, nothing narrower", () => {
    expect(BASE_COLORS).toEqual([
      "white",
      "black",
      "gray",
      "beige",
      "brown",
      "blue",
      "green",
      "red",
      "pink",
    ]);
    expect(COLOR_GROUPS.map((group) => group.colors.length)).toEqual([
      3, 2, 3, 2, 4, 2, 2,
    ]);
    expect(COLOR_KEYS).toHaveLength(27);
  });
});

describe("a base colour includes its shades", () => {
  it.each<[ColorKey, ColorKey[]]>([
    ["blue", ["blue", "light-blue", "navy"]],
    ["white", ["white", "milky", "cream"]],
    ["green", ["green", "olive", "khaki", "mint"]],
    ["red", ["red", "burgundy"]],
    ["pink", ["pink", "powder"]],
    ["beige", ["beige", "sand"]],
    ["brown", ["brown"]],
    ["gray", ["gray"]],
    ["navy", ["navy"]],
  ])("%s → %j", (key, expected) => {
    expect(colorsMatching(key)).toEqual(expected);
  });

  it("«Синій» finds «Блакитний» and «Navy»; «Блакитний» finds only itself", () => {
    expect(matchesColors(card("Блакитний"), ["blue"])).toBe(true);
    expect(matchesColors(card("Navy"), ["blue"])).toBe(true);
    expect(matchesColors(card("синій"), ["light-blue"])).toBe(false);
    expect(matchesColors(card("Navy"), ["light-blue"])).toBe(false);
  });

  it("«Коричневий» does not include «Теракотовий»", () => {
    expect(matchesColors(card("теракотовий"), ["brown"])).toBe(false);
  });

  it("several colours: OR", () => {
    expect(matchesColors(card("чорний"), ["white", "black"])).toBe(true);
    expect(matchesColors(card("молочний"), ["black", "white"])).toBe(true);
    expect(matchesColors(card("червоний"), ["white", "black"])).toBe(false);
    // a card with two colours matches either
    expect(matchesColors(card("сірий", "рожевий"), ["pink"])).toBe(true);
  });

  it("an unknown name is never matched, but no colour chosen keeps every card", () => {
    expect(matchesColors(card("мікс"), ["white"])).toBe(false);
    expect(matchesColors(card("мікс"), [])).toBe(true);
    expect(matchesColors({}, [])).toBe(true);
  });
});
