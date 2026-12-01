import { describe, expect, it } from "vitest";
import { renderToString } from "react-dom/server";
import type { ProductCategory } from "../../api/types";
import { withFilterParams } from "../../shared/filterLinks";
import { filteredQueue } from "../feed/queue";
import { emptyProgress } from "../feed/queue";
import {
  categoryOptions,
  countActiveFilters,
  filterCatalog,
  filterChips,
  isSingleBrandView,
  parseFilters,
  withCategoryToggled,
  withoutFilter,
  withoutFilters,
} from "./catalog";
import { FilterPanel } from "./FilterPanel";
import { filterParams } from "./filterState";

const card = (
  id: string,
  category: ProductCategory | undefined,
  brandName = "Mint",
  priceUah = 1000,
) => ({ id, category, brandName, priceUah });

const CARDS = [
  card("d1", "dresses", "Mint", 2400),
  card("s1", "skirts", "Gunia", 900),
  card("d2", "dresses", "Gunia", 3100),
  card("t1", "tops", "Mint", 700),
  card("x1", undefined, "Mint", 500),
];

const params = (query: string) => new URLSearchParams(query);
const ids = (items: readonly { id: string }[]) => items.map((item) => item.id);

describe("?category= in the URL (ADR-0019)", () => {
  it("keeps known keys in URL order, without repeats; unknown keys are ignored", () => {
    expect(
      parseFilters(
        params(
          "category=skirts&category=hats&category=dresses&category=skirts&category=DRESSES",
        ),
      ).categories,
    ).toEqual(["skirts", "dresses"]);
    expect(parseFilters(params("category=")).categories).toEqual([]);
  });

  it("a pill click adds the key, a second click removes it; other parameters stay", () => {
    const one = withCategoryToggled(params("brand=mint"), "dresses");
    expect(one.toString()).toBe("brand=mint&category=dresses");
    const two = withCategoryToggled(one, "skirts");
    expect(two.getAll("category")).toEqual(["dresses", "skirts"]);
    expect(withCategoryToggled(two, "dresses").getAll("category")).toEqual([
      "skirts",
    ]);
  });

  it("is carried between / and /feed and remembered like the other filters", () => {
    expect(withFilterParams("/feed", "category=dresses&x=1")).toBe(
      "/feed?category=dresses",
    );
    expect(
      filterParams(parseFilters(params("brand=mint&category=tops"))).toString(),
    ).toBe("category=tops&brand=mint");
  });
});

describe("filterCatalog with categories", () => {
  it("one category", () => {
    expect(
      ids(filterCatalog(CARDS, parseFilters(params("category=dresses")))),
    ).toEqual(["d1", "d2"]);
  });

  it("several categories: OR between them", () => {
    expect(
      ids(
        filterCatalog(
          CARDS,
          parseFilters(params("category=dresses&category=skirts")),
        ),
      ),
    ).toEqual(["d1", "s1", "d2"]);
  });

  it("a card without a category counts as «Інше»", () => {
    expect(
      ids(filterCatalog(CARDS, parseFilters(params("category=other")))),
    ).toEqual(["x1"]);
  });

  it("AND with the brand and the price", () => {
    expect(
      ids(
        filterCatalog(
          CARDS,
          parseFilters(params("category=dresses&brand=gunia")),
        ),
      ),
    ).toEqual(["d2"]);
    expect(
      ids(
        filterCatalog(
          CARDS,
          parseFilters(
            params("category=dresses&category=skirts&maxPrice=2500"),
          ),
        ),
      ),
    ).toEqual(["d1", "s1"]);
  });

  it("works in the swipe feed queue too", () => {
    const filters = parseFilters(params("category=dresses&brand=mint"));
    expect(ids(filteredQueue(CARDS, filters, emptyProgress))).toEqual(["d1"]);
  });
});

describe("category chips, «Скинути все» and the badge", () => {
  const filters = parseFilters(
    params("category=dresses&category=skirts&brand=mint"),
  );

  it("one chip per category, «Сукні ✕», before the brands", () => {
    const chips = filterChips(filters, []);
    expect(chips.map((chip) => chip.label)).toEqual([
      "Сукні",
      "Спідниці",
      "mint",
    ]);
    expect(chips[0]).toEqual({
      id: "category:dresses",
      label: "Сукні",
      removeLabel: "Скинути фільтр: Сукні",
    });
  });

  it("the ✕ of a chip removes only that category", () => {
    const next = withoutFilter(
      params("category=dresses&category=skirts&brand=mint"),
      "category:dresses",
    );
    expect(next.getAll("category")).toEqual(["skirts"]);
    expect(next.get("brand")).toBe("mint");
  });

  it("counts in the badge and goes with «Скинути все»", () => {
    expect(countActiveFilters(filters)).toBe(3);
    expect(
      withoutFilters(
        params("category=dresses&brand=mint&product=1"),
      ).toString(),
    ).toBe("product=1");
  });

  it("a brand with a category is not the brand page", () => {
    expect(
      isSingleBrandView(parseFilters(params("brand=mint&category=tops"))),
    ).toBe(false);
  });
});

describe("categoryOptions", () => {
  it("only categories with products, in the order of the list, with counts", () => {
    expect(categoryOptions(CARDS)).toEqual([
      { key: "tops", label: "Футболки й топи", count: 1 },
      { key: "dresses", label: "Сукні", count: 2 },
      { key: "skirts", label: "Спідниці", count: 1 },
      { key: "other", label: "Інше", count: 1 },
    ]);
  });

  it("keeps a chosen category without products, so it can be unpressed", () => {
    expect(
      categoryOptions([card("a", "tops")], ["jumpsuits"]).map((o) => o.key),
    ).toEqual(["tops", "jumpsuits"]);
  });
});

describe("the filter panel has no «Категорія одягу» (the header's «Одяг» menu has the categories)", () => {
  it("not even with a category chosen in the URL", () => {
    const html = renderToString(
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
        onResetAll={() => {}}
        resultCount={3}
        announcement={null}
      />,
    );
    expect(html).not.toContain("Категорія одягу");
    expect(html).not.toContain('id="f-category-button"');
  });
});
