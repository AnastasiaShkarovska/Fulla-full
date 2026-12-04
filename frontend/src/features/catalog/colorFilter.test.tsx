import { renderToString } from "react-dom/server";
import { describe, expect, it } from "vitest";
import type { FeedCard } from "../../api/types";
import { catalogTexts as t } from "../../shared/messages.uk";
import {
  colorOptions,
  countActiveFilters,
  filterCatalog,
  filterChips,
  NO_FILTERS,
  parseFilters,
  withColorToggled,
  withoutColorFilter,
  withoutFilter,
  withoutFilters,
} from "./catalog";
import { ColorFilter } from "./ColorFilter";
import { filterParams } from "./filterState";

const card = (
  id: string,
  colors: string[],
  extra: Partial<FeedCard> = {},
): FeedCard => ({
  id,
  name: `Річ ${id}`,
  brandName: "Lileya",
  priceUah: 1000,
  photoUrl: `https://img.example/${id}.jpg`,
  productUrl: `https://lileya.example/${id}`,
  brandStoreCities: [],
  colors: colors.map((name) => ({ name, hex: null })),
  ...extra,
});

const CATALOGUE: FeedCard[] = [
  card("a", ["Синій"]),
  card("b", ["Блакитний"]),
  card("c", ["Navy"], { brandName: "Gunia" }),
  card("d", ["білий меланж"]),
  card("e", ["молочний"]),
  card("f", ["теракотовий"]),
  card("g", ["невідомий відтінок"]),
  card("h", []),
];

const ids = (items: readonly FeedCard[]) => items.map((item) => item.id);
const filtersOf = (query: string) => parseFilters(new URLSearchParams(query));

describe("?color= in the catalogue's filters", () => {
  it("only keys of the list, each once; nothing chosen = no key at all", () => {
    expect(filtersOf("color=blue&color=Blue&color=nope").colors).toEqual([
      "blue",
    ]);
    expect(filtersOf("brand=x")).not.toHaveProperty("colors");
  });

  it("«Синій» includes «Блакитний» and «Темно-синій»; a shade finds only itself", () => {
    expect(ids(filterCatalog(CATALOGUE, filtersOf("color=blue")))).toEqual([
      "a",
      "b",
      "c",
    ]);
    expect(
      ids(filterCatalog(CATALOGUE, filtersOf("color=light-blue"))),
    ).toEqual(["b"]);
  });

  it("several colours: OR; unknown names are never found but stay without a colour filter", () => {
    expect(
      ids(filterCatalog(CATALOGUE, filtersOf("color=white&color=terracotta"))),
    ).toEqual(["d", "e", "f"]);
    expect(ids(filterCatalog(CATALOGUE, NO_FILTERS))).toContain("g");
  });

  it("AND with the other filters", () => {
    expect(
      ids(filterCatalog(CATALOGUE, filtersOf("color=blue&brand=gunia"))),
    ).toEqual(["c"]);
  });

  it("toggles in the URL, counts on «Фільтри», has a chip, is reset with the rest", () => {
    let params = withColorToggled(new URLSearchParams("q=1"), "blue");
    params = withColorToggled(params, "navy");
    expect(params.getAll("color")).toEqual(["blue", "navy"]);
    expect(withColorToggled(params, "blue").getAll("color")).toEqual(["navy"]);
    const filters = parseFilters(params);
    expect(countActiveFilters(filters)).toBe(2);
    const chips = filterChips(filters, []);
    expect(chips.map((chip) => chip.label)).toEqual(["Синій", "Темно-синій"]);
    expect(chips[0]?.removeLabel).toBe("Скинути фільтр: колір Синій");
    expect(withoutFilter(params, "color:blue").getAll("color")).toEqual([
      "navy",
    ]);
    expect(withoutFilters(params).has("color")).toBe(false);
    expect(filterParams(filters).getAll("color")).toEqual(["blue", "navy"]);
  });
});

describe("the counts next to the colours", () => {
  it("a base colour counts its shades; only colours with cards; in the list's order", () => {
    expect(colorOptions(CATALOGUE)).toEqual([
      { key: "white", label: "Білий", count: 2 },
      { key: "blue", label: "Синій", count: 3 },
      { key: "milky", label: "Молочний", count: 1 },
      { key: "light-blue", label: "Блакитний", count: 1 },
      { key: "navy", label: "Темно-синій", count: 1 },
      { key: "terracotta", label: "Теракотовий", count: 1 },
    ]);
  });

  it("follow the other filters, not the colour itself; a chosen colour without cards stays", () => {
    const filters = filtersOf("brand=gunia&color=white");
    const others = filterCatalog(CATALOGUE, withoutColorFilter(filters));
    expect(colorOptions(others, filters.colors)).toEqual([
      { key: "white", label: "Білий", count: 0 },
      { key: "blue", label: "Синій", count: 1 },
      { key: "navy", label: "Темно-синій", count: 1 },
    ]);
  });

  it("«Показати N товарів» counts the colour too", () => {
    expect(filterCatalog(CATALOGUE, filtersOf("color=white"))).toHaveLength(2);
    expect(t.showResults(2)).toBe("Показати 2 товари");
  });
});

describe("«Колір» in the panel", () => {
  const render = (expanded: boolean, selected: string[] = []) =>
    renderToString(
      <ColorFilter
        id="p-color"
        options={colorOptions(CATALOGUE, selected as never)}
        selected={selected as never}
        onToggle={() => {}}
        expanded={expanded}
        onToggleExpanded={() => {}}
      />,
    );

  it("the base colours with a 22 px swatch, the name and the count; the shades behind «Більше кольорів +»", () => {
    const html = render(false);
    expect(html).toMatch(
      /aria-pressed="false" aria-label="Синій, 3 товари"[^>]*>[\s\S]*?_colorSwatch_[^>]*data-color="blue"[\s\S]*?Синій<\/span>[\s\S]*?\(3\)/,
    );
    expect(html).toContain("Більше кольорів");
    expect(html).not.toContain("Блакитний");
    expect(html).toMatch(/aria-expanded="false"/);
  });

  it("expanded: the groups with their titles, only colours with cards", () => {
    const html = render(true);
    expect(html).toContain(">Світлі</p>");
    expect(html).toContain(">Сині</p>");
    expect(html).toContain(">Жовті й помаранчеві</p>");
    expect(html).not.toContain(">Фіолетові</p>");
    expect(html).toContain("Блакитний");
    expect(html).toContain("Згорнути");
  });

  it("a chosen shade keeps the groups open; a chosen colour is pressed", () => {
    const html = render(false, ["navy"]);
    expect(html).toContain("Темно-синій");
    expect(html).toMatch(
      /aria-pressed="true" aria-label="Темно-синій, 1 товар"/,
    );
    // no «Більше кольорів» button: the groups cannot be closed over a choice
    expect(html).not.toContain("aria-expanded");
  });

  it("the look: 22 px swatches with a thin ring, white with the grey border, green when chosen", async () => {
    const { readFileSync } = await import("node:fs");
    const css = readFileSync(
      "src/features/catalog/CatalogPage.module.css",
      "utf8",
    );
    expect(css).toMatch(
      /\.colorSwatch \{[^}]*width: 22px;[^}]*height: 22px;[^}]*border: 1px solid/,
    );
    expect(css).toMatch(
      /\.colorSwatch\[data-color="white"\][\s\S]*?border-color: var\(--color-gray-border\)/,
    );
    expect(css).toMatch(
      /\.color\[aria-pressed="true"\] \.colorName \{[^}]*color: var\(--color-green\)/,
    );
  });
});
