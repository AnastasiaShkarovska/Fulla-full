import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { renderToString } from "react-dom/server";
import type { CitySelection } from "../../shared/cities";
import { filteredQueue, emptyProgress } from "../feed/queue";
import {
  countActiveFilters,
  filterCatalog,
  filterChips,
  hasStoreIn,
  parseFilters,
  sortByStoreIn,
  storeBadge,
  withNearbyToggled,
  withoutFilter,
  withoutFilters,
} from "./catalog";
import { FilterPanel } from "./FilterPanel";

const card = (
  id: string,
  brandStoreCities: string[] = [],
  priceUah = 1000,
) => ({
  id,
  brandName: `Brand ${id}`,
  priceUah,
  brandStoreCities,
});

const CARDS = [
  card("online1"),
  card("kyiv", ["kyiv"]),
  card("online2"),
  card("lviv", ["lviv"], 3000),
  card("stryi", ["stryi"]),
  card("odesa", ["odesa"]),
];

const ALL: CitySelection = { kind: "all" };
const LVIV: CitySelection = { kind: "city", key: "lviv" };
const LVIVSKA: CitySelection = { kind: "region", key: "lvivska" };
const ids = (items: readonly { id: string }[]) => items.map((item) => item.id);

describe("hasStoreIn", () => {
  it("a city: that city only; a region: any of its cities; all of Ukraine: never", () => {
    expect(hasStoreIn(card("a", ["lviv"]), LVIV)).toBe(true);
    expect(hasStoreIn(card("a", ["stryi"]), LVIV)).toBe(false);
    expect(hasStoreIn(card("a", ["stryi"]), LVIVSKA)).toBe(true);
    expect(hasStoreIn(card("a", ["kyiv"]), LVIVSKA)).toBe(false);
    expect(hasStoreIn(card("a", ["lviv"]), ALL)).toBe(false);
    expect(hasStoreIn({}, LVIV)).toBe(false);
  });
});

describe("sorting: brands with a shop in the chosen place first", () => {
  it("is stable: both groups keep their own order", () => {
    expect(ids(sortByStoreIn(CARDS, LVIVSKA))).toEqual([
      "lviv",
      "stryi",
      "online1",
      "kyiv",
      "online2",
      "odesa",
    ]);
    expect(ids(sortByStoreIn(CARDS, LVIV))[0]).toBe("lviv");
  });

  it("changes nothing for all of Ukraine (the very same list)", () => {
    expect(sortByStoreIn(CARDS, ALL)).toBe(CARDS);
  });

  it("puts them first in the swipe queue too", () => {
    expect(
      ids(
        filteredQueue(
          CARDS,
          parseFilters(new URLSearchParams()),
          emptyProgress,
          LVIVSKA,
        ),
      ),
    ).toEqual(["lviv", "stryi", "online1", "kyiv", "online2", "odesa"]);
  });

  it("marks those cards «Магазин у Львові» / «Магазин у Львівській обл.»", () => {
    expect(storeBadge(card("a", ["lviv"]), LVIV)).toBe("Магазин у Львові");
    expect(storeBadge(card("a", ["stryi"]), LVIVSKA)).toBe(
      "Магазин у Львівській обл.",
    );
    expect(storeBadge(card("a", ["kyiv"]), LVIV)).toBeNull();
    expect(storeBadge(card("a", ["lviv"]), ALL)).toBeNull();
  });
});

describe("«Лише бренди з магазином у моєму місті» (?nearby=1)", () => {
  const nearby = parseFilters(new URLSearchParams("nearby=1&maxPrice=2000"));

  it("filters, AND with the other filters", () => {
    expect(nearby.nearby).toBe(true);
    expect(ids(filterCatalog(CARDS, nearby, LVIVSKA))).toEqual(["stryi"]);
    expect(
      ids(
        filterCatalog(
          CARDS,
          parseFilters(new URLSearchParams("nearby=1")),
          LVIVSKA,
        ),
      ),
    ).toEqual(["lviv", "stryi"]);
  });

  it("does nothing with all of Ukraine", () => {
    expect(
      ids(
        filterCatalog(
          CARDS,
          parseFilters(new URLSearchParams("nearby=1")),
          ALL,
        ),
      ),
    ).toEqual(ids(CARDS));
  });

  it("has a chip «Магазин у Львові ✕», counts in the badge and goes with «Скинути все»", () => {
    const chips = filterChips(nearby, [], LVIV);
    expect(chips[0]).toEqual({
      id: "nearby",
      label: "Магазин у Львові",
      removeLabel: "Скинути фільтр: Магазин у Львові",
    });
    expect(filterChips(nearby, [], ALL).map((chip) => chip.id)).not.toContain(
      "nearby",
    );
    expect(countActiveFilters(nearby)).toBe(2);
    const params = new URLSearchParams("nearby=1&maxPrice=2000&product=1");
    expect(withoutFilter(params, "nearby").toString()).toBe(
      "maxPrice=2000&product=1",
    );
    expect(withoutFilters(params).toString()).toBe("product=1");
  });

  it("the switch toggles ?nearby=1", () => {
    const on = withNearbyToggled(new URLSearchParams("brand=mint"));
    expect(on.toString()).toBe("brand=mint&nearby=1");
    expect(withNearbyToggled(on).toString()).toBe("brand=mint");
  });

  function panel(
    nearbyProp: { label: string; on: boolean; onToggle: () => void } | null,
  ) {
    return renderToString(
      <FilterPanel
        applied={{ chips: [], onRemove: () => undefined }}
        id="f"
        isDrawer={false}
        onClose={() => {}}
        appliedPrice={{ min: null, max: null }}
        onApplyPrice={() => {}}
        onResetPrice={() => {}}
        brandOptions={[]}
        selectedBrands={[]}
        onToggleBrand={() => {}}
        sizeOptions={[]}
        selectedSizes={[]}
        onToggleSize={() => {}}
        nearby={nearbyProp}
        onResetAll={() => {}}
        resultCount={3}
        announcement={null}
      />,
    );
  }

  it("is a switch in the panel only when a place is chosen", () => {
    const html = panel({
      label: "Лише бренди з магазином у Львові",
      on: true,
      onToggle: () => {},
    });
    expect(html).toMatch(/role="switch"[^>]*aria-checked="true"/);
    expect(html).toContain("Лише бренди з магазином у Львові");
    expect(panel(null)).not.toContain('role="switch"');
  });

  it("sits at the very bottom: after every group (size, price, brand, category…), before «Показати»", () => {
    const html = panel({
      label: "Лише бренди з магазином у Києві",
      on: false,
      onToggle: () => {},
    });
    const row = html.search(/class="[^"]*_nearbyRow_/);
    const groups = [...html.matchAll(/class="[^"]*_group_\w+"/g)];
    const footer = html.search(/class="[^"]*_panelFooter_/);
    expect(groups.length).toBeGreaterThan(0);
    expect(row).toBeGreaterThan(groups.at(-1)?.index ?? Infinity);
    expect(row).toBeLessThan(footer);
    // «Розмір» comes before it, not after.
    expect(html.indexOf(">Розмір<")).toBeLessThan(row);
  });

  it("has the groups' thin line over it, laid on the last group's line (one line, not two)", () => {
    const css = readFileSync(
      "src/features/catalog/CatalogPage.module.css",
      "utf8",
    );
    const rule = css.match(/\n\.nearbyRow\s*{([^}]*)}/)?.[1] ?? "";
    const group = css.match(/\n\.group\s*{([^}]*)}/)?.[1] ?? "";
    expect(group).toContain(
      "border-bottom: var(--border-width) solid var(--color-gray-border);",
    );
    expect(rule).toContain(
      "border-top: var(--border-width) solid var(--color-gray-border);",
    );
    expect(rule).toContain("margin-top: calc(-1 * var(--border-width));");
    expect(rule).not.toContain("border-bottom");
  });
});
