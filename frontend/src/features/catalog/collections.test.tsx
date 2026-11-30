/**
 * ADR-0020: «Всі. Свої» is one brand; its source brands are collections (FeedCard.collectionName).
 * One brand in «Бренди» and in the «Бренд» filter; pills of collections on its brand page, kept in
 * the URL (?brand=<key>&collection=<key>); the collection under the brand on the cards.
 */
import { describe, expect, it, vi } from "vitest";
import { renderToString } from "react-dom/server";
import { MemoryRouter } from "react-router";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { FeedCard } from "../../api/types";
import { ProductCard } from "../../shared/ProductCard/ProductCard";
import {
  FAVORITES_STORAGE_KEY,
  createFavoriteList,
} from "../../shared/productLists";
import { memoryStorage } from "../../shared/testStorage";
import { CART_STORAGE_KEY, addToCart, readCart } from "../cart/cart";
import { feedQueryKey } from "../feed/FeedPage";
import { CatalogPage } from "./CatalogPage";
import {
  COLLECTION_ROWS,
  CollectionPillsView,
  firstHiddenPill,
} from "./CollectionPills";
import {
  brandOptions,
  collectionOptions,
  countActiveFilters,
  filterCatalog,
  filterChips,
  isSingleBrandView,
  parseFilters,
  withBrandToggled,
  withCollection,
  withoutFilter,
  withoutFilters,
} from "./catalog";
import { filterParams, withFiltersApplied } from "./filterState";

vi.mock("../../shared/reveal", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../../shared/reveal")>()),
  useReveal: () => () => undefined,
}));

const MARKET = "Всі. Свої";
const KEY = "всі. свої";

const card = (
  id: string,
  brandName: string,
  collectionName?: string,
): FeedCard => ({
  id,
  name: `Товар ${id}`,
  brandName,
  priceUah: 1000,
  photoUrl: "https://img.example/x.jpg",
  productUrl: "https://brand.example/x",
  ...(collectionName === undefined ? {} : { collectionName }),
});

const FEED: FeedCard[] = [
  card("s1", MARKET, "SIL'"),
  card("s2", MARKET, "SIL’"),
  card("t1", MARKET, "Tim Faden"),
  card("l1", MARKET, "Lucky Humanoid"),
  // The importer's fallback: a card of the marketplace without a collection.
  card("v1", MARKET),
  card("g1", "Gunia"),
];

const params = (query: string) => new URLSearchParams(query);

function page(url: string) {
  const client = new QueryClient();
  client.setQueryData(feedQueryKey, { items: FEED });
  return renderToString(
    <QueryClientProvider client={client}>
      <MemoryRouter initialEntries={[url]}>
        <CatalogPage />
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

describe("collectionOptions", () => {
  it("lists the collections of one brand with counts, by name; spellings are one", () => {
    expect(collectionOptions(FEED, KEY)).toEqual([
      { key: "lucky humanoid", label: "Lucky Humanoid", count: 1 },
      { key: "sil'", label: "SIL'", count: 2 },
      { key: "tim faden", label: "Tim Faden", count: 1 },
    ]);
  });

  it("is empty for a brand without collections", () => {
    expect(collectionOptions(FEED, "gunia")).toEqual([]);
  });
});

describe("the «Бренд» filter: a marketplace is one entry", () => {
  it("has «Всі. Свої» once with all its cards and no collection entries", () => {
    expect(brandOptions(FEED)).toEqual([
      { key: KEY, label: MARKET, count: 5 },
      { key: "gunia", label: "Gunia", count: 1 },
    ]);
  });
});

describe("?collection= in the URL", () => {
  it("is read only together with exactly one brand", () => {
    expect(parseFilters(params(`brand=${KEY}&collection=SIL’`))).toMatchObject({
      brands: [KEY],
      collection: "sil'",
    });
    expect(parseFilters(params("collection=sil'")).collection).toBeUndefined();
    expect(
      parseFilters(params(`brand=${KEY}&brand=gunia&collection=sil'`))
        .collection,
    ).toBeUndefined();
  });

  it("filters the grid to that collection", () => {
    const filters = parseFilters(params(`brand=${KEY}&collection=sil'`));
    expect(filterCatalog(FEED, filters).map((c) => c.id)).toEqual(["s1", "s2"]);
    const all = parseFilters(params(`brand=${KEY}`));
    expect(filterCatalog(FEED, all)).toHaveLength(5);
  });

  it("keeps the brand page a brand page and counts as a filter", () => {
    const filters = parseFilters(params(`brand=${KEY}&collection=sil'`));
    expect(isSingleBrandView(filters)).toBe(true);
    expect(countActiveFilters(filters)).toBe(2);
  });

  it("round-trips through the filter query string and survives other filters", () => {
    const filters = parseFilters(params(`brand=${KEY}&collection=sil'`));
    expect(parseFilters(filterParams(filters))).toEqual(filters);
    const applied = withFiltersApplied(
      params("product=1&collection=x"),
      filters,
    );
    expect(applied.get("product")).toBe("1");
    expect(applied.getAll("collection")).toEqual(["sil'"]);
  });

  it("a pill sets or clears it; the brand and the rest stay", () => {
    const base = params(`brand=${KEY}&maxPrice=2000`);
    const chosen = withCollection(base, "Tim Faden");
    expect(chosen.get("collection")).toBe("tim faden");
    expect(chosen.get("brand")).toBe(KEY);
    expect(chosen.get("maxPrice")).toBe("2000");
    expect(withCollection(chosen, null).has("collection")).toBe(false);
  });

  it("goes away with its brand: brand toggle, the brand chip, «Скинути все»", () => {
    const query = params(`brand=${KEY}&collection=sil'`);
    expect(withBrandToggled(query, "gunia").has("collection")).toBe(false);
    expect(withoutFilter(query, `brand:${KEY}`).has("collection")).toBe(false);
    expect(withoutFilters(query).has("collection")).toBe(false);
    expect(withoutFilter(query, "collection").get("brand")).toBe(KEY);
  });

  it("off the brand page it is a chip with the collection's name", () => {
    const filters = parseFilters(
      params(`brand=${KEY}&collection=sil'&maxPrice=2000`),
    );
    const chips = filterChips(
      filters,
      brandOptions(FEED),
      undefined,
      collectionOptions(FEED, KEY),
    );
    expect(chips.map((chip) => chip.label)).toContain("Колекція: SIL'");
  });
});

describe("brand page: the «Колекції» block", () => {
  it("shows «Усі · N» first, then every collection by name, «Усі» pressed", () => {
    const markup = page(`/?brand=${encodeURIComponent(KEY)}`);
    expect(markup).toMatch(/<h2 id="collections-title"[^>]*>Колекції<\/h2>/);
    const pills = [
      ...markup.matchAll(/aria-pressed="(true|false)">([^<]+)<\/button>/g),
    ]
      .map(([, pressed, text]) => `${pressed}:${text}`)
      .filter((pill) => pill.includes(" · "));
    expect(pills).toEqual([
      "true:Усі · 5",
      "false:Lucky Humanoid · 1",
      "false:SIL&#x27; · 2",
      "false:Tim Faden · 1",
    ]);
    // Text only: no photos, no monograms, no tiles in the block.
    const block = markup.slice(
      markup.indexOf('aria-labelledby="collections-title"'),
      markup.indexOf(
        "</section>",
        markup.indexOf('aria-labelledby="collections-title"'),
      ),
    );
    expect(block).not.toContain("<img");
    expect(block).not.toContain("monogram");
  });

  it("presses the collection of the URL, shows only its cards and its chip", () => {
    const markup = page(
      `/?brand=${encodeURIComponent(KEY)}&collection=${encodeURIComponent("sil'")}`,
    );
    expect(markup).toContain('aria-pressed="true">SIL&#x27; · 2</button>');
    expect(markup).toContain('aria-pressed="false">Усі · 5</button>');
    expect(markup).toContain("Товар s1");
    expect(markup).toContain("Товар s2");
    expect(markup).not.toContain("Товар t1");
    // The chosen collection is a chip with ✕; the brand itself has no chip on its own page.
    expect(markup).toMatch(
      /<button[^>]*aria-label="Скинути фільтр: колекція SIL&#x27;"[^>]*>Колекція: SIL&#x27;/,
    );
    expect(markup).not.toContain("Скинути фільтр: бренд");
  });

  it("is not shown for a brand without collections", () => {
    const markup = page("/?brand=gunia");
    expect(markup).not.toContain("collections-title");
    expect(markup).not.toContain("Усі · ");
  });
});

describe("«Колекції»: two rows, then «Усі колекції (N)» / «Згорнути»", () => {
  const collections = collectionOptions(FEED, KEY);
  const view = (hiddenFrom: number | null, expanded: boolean) =>
    renderToString(
      <CollectionPillsView
        collections={collections}
        total={5}
        selected={undefined}
        onSelect={() => {}}
        hiddenFrom={hiddenFrom}
        expanded={expanded}
        onToggle={() => {}}
      />,
    );

  it("finds the first pill below the second row", () => {
    expect(COLLECTION_ROWS).toBe(2);
    expect(firstHiddenPill([0, 0, 0, 52, 52, 104, 104])).toBe(5);
    expect(firstHiddenPill([0, 0, 52, 52])).toBeNull();
    expect(firstHiddenPill([0, 52, 104])).toBe(2);
    expect(firstHiddenPill([])).toBeNull();
  });

  it("all pills fit: no button, nothing clipped", () => {
    const markup = view(null, false);
    expect(markup).not.toContain("Усі колекції (");
    expect(markup).toContain('data-collapsed="false"');
    expect(markup).not.toContain("inert");
  });

  it("collapsed: two rows, the rest inert, «Усі колекції (3)»", () => {
    const markup = view(2, false);
    expect(markup).toContain('data-collapsed="true"');
    expect(markup).toMatch(
      /<button[^>]*aria-expanded="false" aria-controls="collections-list"[^>]*>Усі колекції \(3\)<\/button>/,
    );
    const items = markup.match(/<li[^>]*>/g) ?? [];
    expect(items.map((item) => item.includes("inert"))).toEqual([
      false,
      false,
      true,
      true,
    ]);
  });

  it("expanded: every pill reachable and «Згорнути»", () => {
    const markup = view(2, true);
    expect(markup).toContain('data-collapsed="false"');
    expect(markup).not.toContain("inert");
    expect(markup).toMatch(/aria-expanded="true"[^>]*>Згорнути<\/button>/);
  });
});

describe("«Бренди» on the home page: a marketplace is one tile", () => {
  it("«Всі. Свої» is one tile with all its cards; its collections are not tiles", () => {
    const markup = page("/");
    expect(markup).toContain('aria-label="Бренд Всі. Свої, 5 товарів"');
    expect(markup).not.toContain("Бренд SIL");
    expect(markup).not.toContain("Бренд Tim Faden");
    expect(markup).not.toContain("collections-title");
  });
});

describe("the collection under the brand on the cards", () => {
  it("ProductCard: brand first, then the smaller collection line", () => {
    const markup = renderToString(
      <ProductCard card={card("s1", MARKET, "SIL'")} />,
    );
    const brand = markup.indexOf(`>${MARKET}</p>`);
    const collection = markup.search(
      /_collection[^"]*" title="SIL&#x27;">SIL&#x27;<\/p>/,
    );
    expect(brand).toBeGreaterThan(-1);
    expect(collection).toBeGreaterThan(brand);
    expect(markup).toContain(
      `aria-label="Товар s1, ${MARKET}, SIL&#x27;, 1000 грн"`,
    );
  });

  it("no collection line for a card without one", () => {
    const markup = renderToString(<ProductCard card={card("g1", "Gunia")} />);
    expect(markup).not.toContain("_collection");
  });
});

describe("«Вподобане» and the cart keep working with old saved cards", () => {
  const OLD = {
    id: "old-1",
    name: "Сукня",
    brandName: "SIL'",
    priceUah: 2400,
    photoUrl: "https://img.example/a.jpg",
    productUrl: "https://vsisvoi.ua/a",
  };

  it("«Вподобане»: an item saved before collections reads as it is", () => {
    const storage = memoryStorage();
    storage.setItem(
      FAVORITES_STORAGE_KEY,
      JSON.stringify({ version: 1, items: [OLD] }),
    );
    const list = createFavoriteList(() => storage);
    expect(list.read()).toEqual([OLD]);
  });

  it("«Вподобане»: a new like keeps the collection; a broken one is dropped, not the item", () => {
    const storage = memoryStorage();
    storage.setItem(
      FAVORITES_STORAGE_KEY,
      JSON.stringify({ version: 1, items: [{ ...OLD, collectionName: 42 }] }),
    );
    const list = createFavoriteList(() => storage);
    expect(list.read()).toEqual([OLD]);
    list.add(card("s1", MARKET, "SIL'"));
    expect(list.read()[1]).toMatchObject({
      id: "s1",
      brandName: MARKET,
      collectionName: "SIL'",
    });
    expect(list.read()[1]).not.toHaveProperty("sizes");
  });

  it("cart: an old item reads as it is, a new one keeps its collection", () => {
    const storage = memoryStorage();
    storage.setItem(
      CART_STORAGE_KEY,
      JSON.stringify({ version: 1, items: [OLD] }),
    );
    expect(readCart(storage)).toEqual([OLD]);
    addToCart(card("s1", MARKET, "SIL'"), storage);
    expect(readCart(storage)[1]).toMatchObject({
      brandName: MARKET,
      collectionName: "SIL'",
    });
  });
});
