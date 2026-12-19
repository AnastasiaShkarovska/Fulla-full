import { readFileSync } from "node:fs";
import { describe, expect, it, vi } from "vitest";
import { renderToString } from "react-dom/server";
import { MemoryRouter } from "react-router";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { FeedCard, FeedResponse } from "../../api/types";
import { searchTexts, sortTexts } from "../../shared/messages";
import {
  chosenSortOf,
  sortOf,
  sortProducts,
  withChosenSort,
  withSort,
  SORTS,
  DEFAULT_SORT,
} from "../../shared/productSort";
import { sortOf as searchSortOf } from "../search/searchParams";
import { feedQueryKey } from "../feed/FeedPage";
import { CatalogPage } from "./CatalogPage";
import { FilterPanel } from "./FilterPanel";

// «Сортування» in the filter panel (catalogue and search) and the search's list: one ?sort=.

// Every group of the panel starts collapsed (its body is not rendered); the test of the list
// inside «Ціна» renders the groups open with `groups.open`.
const groups = vi.hoisted(() => ({ open: false }));
vi.mock("./FilterGroup", async (importOriginal) => {
  const original = await importOriginal<typeof import("./FilterGroup")>();
  return {
    ...original,
    FilterGroup: (props: Parameters<typeof original.FilterGroup>[0]) =>
      groups.open ? (
        <original.FilterGroupView
          {...props}
          open
          onToggle={() => undefined}
          reduceMotion
        />
      ) : (
        <original.FilterGroup {...props} />
      ),
  };
});

vi.mock("../../shared/reveal", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../../shared/reveal")>()),
  useReveal: () => () => undefined,
}));

const card = (
  id: string,
  priceUah: number,
  publishedAt?: string,
): FeedCard => ({
  id,
  name: `Сукня ${id}`,
  brandName: `Бренд ${id}`,
  priceUah,
  photoUrl: "https://img.example/x.jpg",
  productUrl: "https://brand.example/x",
  category: "dresses",
  brandStoreCities: [],
  ...(publishedAt === undefined ? {} : { publishedAt }),
});

const CATALOGUE = [
  card("a", 2400, "2026-11-20T10:00:00Z"),
  card("b", 900, "2026-11-28T10:00:00Z"),
  card("c", 5100, "2026-11-25T10:00:00Z"),
  card("d", 900),
];

describe("sort values, URL and labels", () => {
  it("three choices; «Спочатку дешевші» is the default and leaves the URL", () => {
    expect(SORTS).toEqual(["price_asc", "price_desc", "newest"]);
    expect(DEFAULT_SORT).toBe("price_asc");
    expect(sortOf(new URLSearchParams(""))).toBe("price_asc");
    expect(sortOf(new URLSearchParams("sort=nonsense"))).toBe("price_asc");
    expect(sortOf(new URLSearchParams("sort=newest"))).toBe("newest");
    const params = new URLSearchParams("brand=mint&sort=newest");
    expect(withSort(params, "price_asc").toString()).toBe("brand=mint");
    expect(withSort(params, "price_desc").toString()).toBe(
      "brand=mint&sort=price_desc",
    );
    // The search reads the very same parameter.
    expect(searchSortOf(new URLSearchParams("sort=price_desc"))).toBe(
      "price_desc",
    );
  });

  it("an old link with «Вибір FULLA» (?sort=relevance) quietly gets the default", () => {
    expect(sortOf(new URLSearchParams("sort=relevance"))).toBe("price_asc");
    expect(searchSortOf(new URLSearchParams("sort=relevance"))).toBe(
      "price_asc",
    );
  });

  it("the labels: no «Вибір FULLA»; the same in the search's list", () => {
    expect(sortTexts.options).toEqual({
      price_asc: "Спочатку дешевші",
      price_desc: "Спочатку дорожчі",
      newest: "Спочатку нові",
    });
    expect(JSON.stringify(sortTexts)).not.toContain("Вибір FULLA");
    expect(searchTexts.sorts).toBe(sortTexts.options);
    expect(searchTexts.sortLabel).toBe("Сортування");
  });

  it("sorts the whole list: by price either way, the newest first (unpublished last), stable", () => {
    const ids = (sort: Parameters<typeof sortProducts>[1]) =>
      sortProducts(CATALOGUE, sort).map((item) => item.id);
    expect(ids("price_asc")).toEqual(["b", "d", "a", "c"]);
    expect(ids("price_desc")).toEqual(["c", "a", "b", "d"]);
    expect(ids("newest")).toEqual(["b", "c", "a", "d"]);
  });
});

/** The home page at `url` with the feed in the cache (`complete: false` = pages still coming). */
function page(url: string, feed: FeedResponse) {
  const client = new QueryClient();
  client.setQueryData(feedQueryKey, feed);
  return renderToString(
    <QueryClientProvider client={client}>
      <MemoryRouter initialEntries={[url]}>
        <CatalogPage />
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

const tileOrder = (html: string) =>
  [...html.matchAll(/data-open-product="([^"]+)"/g)].map((match) => match[1]);

describe("the catalogue sorts the whole set", () => {
  const priceOf = (id: string | undefined) =>
    CATALOGUE.find((item) => item.id === id)?.priceUah;

  it("?sort=price_asc / price_desc: the tiles by price (equal prices in any order)", () => {
    const up = tileOrder(
      page("/?sort=price_asc", { items: CATALOGUE, complete: true }),
    ).map(priceOf);
    expect(up).toEqual([900, 900, 2400, 5100]);
    const down = tileOrder(
      page("/?sort=price_desc", { items: CATALOGUE, complete: true }),
    ).map(priceOf);
    expect(down).toEqual([5100, 2400, 900, 900]);
  });

  it("?sort=newest: the newest first", () => {
    const html = page("/?sort=newest", { items: CATALOGUE, complete: true });
    expect(tileOrder(html)).toEqual(["b", "c", "a", "d"]);
  });

  it("with a chosen order and pages still coming, no tiles yet (never «the cheapest of the first page»)", () => {
    const html = page("/?sort=price_asc", {
      items: CATALOGUE.slice(0, 2),
      total: 4,
      complete: false,
    });
    expect(tileOrder(html)).toEqual([]);
    // Once every page is in: the cheapest first.
    expect(
      tileOrder(
        page("/?sort=price_asc", { items: CATALOGUE, complete: true }),
      ).map(priceOf),
    ).toEqual([900, 900, 2400, 5100]);
  });

  it("no order chosen (no ?sort=): the random order of this page load, not by price", () => {
    // Without a choice the cards already in are shown at once, in the random order.
    const plain = page("/", {
      items: CATALOGUE.slice(0, 2),
      total: 4,
      complete: false,
    });
    expect([...tileOrder(plain)].sort()).toEqual(["a", "b"]);
    // Two page loads with different seeds: different orders; the same seed: the same order.
    const many = Array.from({ length: 12 }, (_, i) =>
      card(`p${i}`, 1000 + i * 100),
    );
    const load = (random: number) => {
      const spy = vi.spyOn(Math, "random").mockReturnValue(random);
      try {
        return tileOrder(page("/", { items: many, complete: true }));
      } finally {
        spy.mockRestore();
      }
    };
    expect(load(0.1)).toEqual(load(0.1));
    expect(load(0.1)).not.toEqual(load(0.6));
    expect([...load(0.6)].sort()).toEqual(many.map((c) => c.id).sort());
    // a chosen order is shown as chosen, without the shuffle
    for (const random of [0.1, 0.6]) {
      const spy = vi.spyOn(Math, "random").mockReturnValue(random);
      try {
        expect(
          tileOrder(page("/?sort=price_asc", { items: many, complete: true })),
        ).toEqual(many.map((c) => c.id));
      } finally {
        spy.mockRestore();
      }
    }
  });

  it("«Сортування» in the catalogue offers «Без сортування» first; choosing an order keeps it in the URL", () => {
    expect(sortTexts.none).toBe("Без сортування");
    expect(chosenSortOf(new URLSearchParams(""))).toBeNull();
    expect(chosenSortOf(new URLSearchParams("sort=relevance"))).toBeNull();
    expect(chosenSortOf(new URLSearchParams("sort=price_asc"))).toBe(
      "price_asc",
    );
    const params = new URLSearchParams("brand=mint");
    expect(withChosenSort(params, "price_asc").toString()).toBe(
      "brand=mint&sort=price_asc",
    );
    expect(
      withChosenSort(
        new URLSearchParams("brand=mint&sort=newest"),
        null,
      ).toString(),
    ).toBe("brand=mint");
  });
});

describe("the filter panel's «Сортування»", () => {
  const props = {
    id: "filters",
    isDrawer: false,
    onClose: () => undefined,
    appliedPrice: { min: null, max: null },
    onApplyPrice: () => undefined,
    onResetPrice: () => undefined,
    brandOptions: [],
    selectedBrands: [],
    onToggleBrand: () => undefined,
    categoryOptions: [],
    selectedCategories: [],
    onToggleCategory: () => undefined,
    sizeOptions: [],
    selectedSizes: [],
    onToggleSize: () => undefined,
    onResetAll: () => undefined,
    applied: { chips: [], onRemove: () => undefined },
    resultCount: 4,
    announcement: null,
  };

  it("a chosen order: «Ціна» stays collapsed, its heading counts it («Ціна · 1»)", () => {
    const html = renderToString(
      <FilterPanel
        {...props}
        sort={{ value: "price_desc", onChange: () => undefined }}
      />,
    );
    expect(html).toMatch(/id="[^"]*-price-button"[^>]*aria-expanded="false"/);
    expect(html).toMatch(/Ціна<span[^>]*> · 1<\/span>/);
    expect(html).not.toContain("<select");
  });

  it("under the price slider: a «Сортування» list with the chosen value", () => {
    groups.open = true;
    const html = renderToString(
      <FilterPanel
        {...props}
        sort={{ value: "price_desc", onChange: () => undefined }}
      />,
    );
    groups.open = false;
    // No pills any more: one native list.
    expect(html).not.toContain('type="radio"');
    expect(html).not.toContain("<legend");
    const select = /<select[^>]*>[\s\S]*?<\/select>/.exec(html)?.[0] ?? "";
    expect([...select.matchAll(/<option/g)]).toHaveLength(3);
    expect(select).toMatch(/<option value="price_desc" selected="">/);
    // The label is tied to the field.
    const id = /<select[^>]*id="([^"]+)"/.exec(html)?.[1];
    expect(id).toBeTruthy();
    expect(html).toContain(`<label for="${id}"`);
    expect(html).toMatch(/<label[^>]*>Сортування<\/label>/);
    // After the price slider (role="slider") inside the open «Ціна» group.
    expect(html.indexOf('role="slider"')).toBeGreaterThan(-1);
    expect(html.indexOf("<select")).toBeGreaterThan(
      html.indexOf('role="slider"'),
    );
    for (const label of Object.values(sortTexts.options)) {
      expect(select).toContain(`>${label}</option>`);
    }
  });

  it("not in the swipe feed's panel (no sort given)", () => {
    const html = renderToString(<FilterPanel {...props} />);
    expect(html).not.toContain("<select");
  });
});

describe("price group details", () => {
  const css = readFileSync(
    decodeURIComponent(
      new URL("./CatalogPage.module.css", import.meta.url).pathname,
    ),
    "utf8",
  );
  const rule = (selector: string) => {
    const escaped = selector.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    return new RegExp(`\\n${escaped}\\s*\\{([^}]*)\\}`).exec(css)?.[1] ?? "";
  };

  it("«Показати всі ціни» fits one line: normal letter spacing", () => {
    expect(rule(".applyButton,\n.applyButton:hover:not(:disabled)")).toMatch(
      /letter-spacing:\s*normal;/,
    );
  });

  it("the focus ring of «Ціна» is drawn outside the row, so it never covers the first letter", () => {
    expect(rule(".groupToggle:focus-visible")).toMatch(
      /outline-offset:\s*var\(--focus-ring-width\);/,
    );
  });
});
