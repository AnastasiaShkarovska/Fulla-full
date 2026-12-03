/**
 * ADR-0020: «Всі. Свої» is one brand; its source brands are collections (FeedCard.collectionName).
 * One brand in «Бренди» and in the «Бренд» filter; pills of collections on its brand page, kept in
 * the URL (?brand=<key>&collection=<key>); the collection under the brand on the cards.
 */
import { describe, expect, it, vi } from "vitest";
import { isValidElement, type ReactElement, type ReactNode } from "react";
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
import { feedQueryKey } from "../feed/FeedPage";
import { CatalogPage } from "./CatalogPage";
import { CollectionPillsView } from "./CollectionPills";
import {
  brandOptions,
  collectionOptions,
  countActiveFilters,
  filterCatalog,
  filterChips,
  isSingleBrandView,
  MIN_COLLECTION_SIZE,
  minCollectionSize,
  parseFilters,
  withBrandToggled,
  withCollection,
  withoutFilter,
  withoutFilters,
  withOfferedCollection,
} from "./catalog";
import { filterParams, withFiltersApplied } from "./filterState";

vi.mock("../../shared/reveal", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../../shared/reveal")>()),
  useReveal: () => () => undefined,
}));

type AnyProps = Record<string, unknown> & { children?: ReactNode };

/** Every element of a hook-free view's tree (components are not rendered). */
function elements(node: ReactNode): ReactElement<AnyProps>[] {
  if (Array.isArray(node)) return node.flatMap(elements);
  if (!isValidElement<AnyProps>(node)) return [];
  return [node, ...elements(node.props.children)];
}

/**
 * A marketplace under the general rule of ADR-0020 (more than 20 cards). «Всі. Свої» is exempt
 * (addendum 2026-12-03): its own tests are in «Всі. Свої: every collection with a card».
 */
const MARKET = "Маркет Свої";
const KEY = "маркет свої";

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

/** `count` cards of one collection of the marketplace: ids prefix1…prefixN. */
const many = (
  prefix: string,
  count: number,
  name: (i: number) => string,
): FeedCard[] =>
  Array.from({ length: count }, (_, i) =>
    card(`${prefix}${i + 1}`, MARKET, name(i + 1)),
  );

/**
 * Only collections with MORE than 20 cards are offered (ADR-0020, addendum 2026-12-02): SIL' (22,
 * two spellings) and Tim Faden (21) are; Lucky Humanoid (exactly 20) and Mini (2) are not.
 */
const FEED: FeedCard[] = [
  ...many("s", 22, (i) => (i % 2 === 1 ? "SIL'" : "SIL’")),
  ...many("t", 21, () => "Tim Faden"),
  ...many("l", 20, () => "Lucky Humanoid"),
  ...many("m", 2, () => "Mini"),
  // The importer's fallback: a card of the marketplace without a collection.
  card("v1", MARKET),
  card("g1", "Gunia"),
];
/** Every card of the marketplace: «Усі · 66». */
const MARKET_TOTAL = 66;

const params = (query: string) => new URLSearchParams(query);

function page(url: string, items: FeedCard[] = FEED) {
  const client = new QueryClient();
  client.setQueryData(feedQueryKey, { items });
  return renderToString(
    <QueryClientProvider client={client}>
      <MemoryRouter initialEntries={[url]}>
        <CatalogPage />
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

describe("collectionOptions", () => {
  it("lists the offered collections of one brand with counts, by name; spellings are one", () => {
    expect(collectionOptions(FEED, KEY)).toEqual([
      { key: "sil'", label: "SIL'", count: 22 },
      { key: "tim faden", label: "Tim Faden", count: 21 },
    ]);
  });

  it("offers a collection with 21 cards, not one with 20 or fewer (MIN_COLLECTION_SIZE = 20)", () => {
    expect(MIN_COLLECTION_SIZE).toBe(20);
    const keys = collectionOptions(FEED, KEY).map((option) => option.key);
    expect(keys).toContain("tim faden");
    expect(keys).not.toContain("lucky humanoid");
    expect(keys).not.toContain("mini");
    // One more card and the 20 become 21: offered.
    const grown = [...FEED, card("l21", MARKET, "Lucky Humanoid")];
    expect(collectionOptions(grown, KEY).map((option) => option.key)).toContain(
      "lucky humanoid",
    );
  });

  it("counts only the given cards (the loaded catalogue)", () => {
    // A card that is not Published any more is not in the feed: SIL' drops to 20.
    const fewer = FEED.filter((c) => c.id !== "s1" && c.id !== "s2");
    expect(collectionOptions(fewer, KEY).map((option) => option.key)).toEqual([
      "tim faden",
    ]);
  });

  it("is empty for a brand without collections", () => {
    expect(collectionOptions(FEED, "gunia")).toEqual([]);
  });
});

describe("«Всі. Свої»: every collection with a card (ADR-0020, addendum 2026-12-03)", () => {
  const VSISVOI = "Всі. Свої";
  const VSISVOI_KEY = "всі. свої";
  /** As imported: 25 fixed collections, up to 15 cards each (one has only 1). */
  const names = Array.from({ length: 25 }, (_, i) => `Колекція ${i + 1}`);
  const catalogue: FeedCard[] = names.flatMap((name, i) =>
    Array.from({ length: i === 0 ? 1 : 15 }, (_, n) =>
      card(`c${i}-${n}`, VSISVOI, name),
    ),
  );

  it("offers all 25 collections, a collection with 1 card too (the >20 rule does not apply)", () => {
    const options = collectionOptions(catalogue, VSISVOI_KEY);
    expect(options).toHaveLength(25);
    expect(options.find((o) => o.label === "Колекція 1")?.count).toBe(1);
    expect(options.every((o) => o.count <= 15)).toBe(true);
  });

  it("GUARD: the exemption stays for «Всі. Свої» only; others keep «more than 20»", () => {
    expect(minCollectionSize(VSISVOI_KEY)).toBe(0);
    expect(minCollectionSize(KEY)).toBe(MIN_COLLECTION_SIZE);
    expect(MIN_COLLECTION_SIZE).toBe(20);
    // The same 25 × 15 cards under another marketplace: none is offered.
    const other = catalogue.map((c) => ({ ...c, brandName: MARKET }));
    expect(collectionOptions(other, KEY)).toEqual([]);
  });

  it("?collection= of a 1-card collection stays (not «Усі»)", () => {
    const filters = parseFilters(
      params(`brand=${encodeURIComponent(VSISVOI_KEY)}&collection=колекція 1`),
    );
    expect(withOfferedCollection(filters, catalogue).collection).toBe(
      "колекція 1",
    );
  });
});

describe("small collections stay in the catalogue", () => {
  it("their cards are under «Усі» of the brand", () => {
    const all = filterCatalog(FEED, parseFilters(params(`brand=${KEY}`)));
    expect(all).toHaveLength(MARKET_TOTAL);
    expect(all.map((c) => c.id)).toEqual(
      expect.arrayContaining(["l1", "l20", "m1", "m2"]),
    );
  });

  it("?collection= of a small collection falls back to «Усі» (withOfferedCollection)", () => {
    const filters = parseFilters(params(`brand=${KEY}&collection=mini`));
    const offered = withOfferedCollection(filters, FEED);
    expect(offered.collection).toBeUndefined();
    expect(offered.brands).toEqual([KEY]);
    expect(isSingleBrandView(offered)).toBe(true);
    expect(filterCatalog(FEED, offered)).toHaveLength(MARKET_TOTAL);
    // No chip for it: the filters no longer have a collection.
    const chips = filterChips(
      offered,
      brandOptions(FEED),
      undefined,
      collectionOptions(FEED, KEY),
    );
    expect(chips.some((chip) => chip.id === "collection")).toBe(false);
  });

  it("an offered collection stays; while the catalogue is loading nothing is dropped", () => {
    const filters = parseFilters(params(`brand=${KEY}&collection=sil'`));
    expect(withOfferedCollection(filters, FEED).collection).toBe("sil'");
    const small = parseFilters(params(`brand=${KEY}&collection=mini`));
    expect(withOfferedCollection(small, null).collection).toBe("mini");
  });
});

describe("the «Бренд» filter: a marketplace is one entry", () => {
  it("has the marketplace once with all its cards and no collection entries", () => {
    expect(brandOptions(FEED)).toEqual([
      { key: KEY, label: MARKET, count: MARKET_TOTAL },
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
    expect(filterCatalog(FEED, filters).map((c) => c.id)).toEqual(
      Array.from({ length: 22 }, (_, i) => `s${i + 1}`),
    );
    const all = parseFilters(params(`brand=${KEY}`));
    expect(filterCatalog(FEED, all)).toHaveLength(MARKET_TOTAL);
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
  it("is collapsed by default: no pills, only «Колекції (2)» (without «Усі»)", () => {
    const markup = page(`/?brand=${encodeURIComponent(KEY)}`);
    expect(markup).toMatch(/<h2 id="collections-title"[^>]*>Колекції<\/h2>/);
    expect(markup).toMatch(
      /<button[^>]*aria-expanded="false" aria-controls="collections-list"[^>]*>Колекції \(2\)<svg/,
    );
    expect(markup).toContain('id="collections-list"');
    expect(markup).not.toContain(`Усі · ${MARKET_TOTAL}`);
    expect(markup).not.toContain("Tim Faden · 21");
  });

  it("opened with ?collection=: still collapsed, the chosen pill with ✕ next to the button", () => {
    const markup = page(
      `/?brand=${encodeURIComponent(KEY)}&collection=${encodeURIComponent("sil'")}`,
    );
    expect(markup).toMatch(/aria-expanded="false"[^>]*>Колекції \(2\)/);
    expect(markup).toMatch(
      /<button[^>]*aria-label="Скинути фільтр: колекція SIL&#x27;"[^>]*><span[^>]*>SIL&#x27; · 22<\/span><svg/,
    );
    expect(markup).not.toContain(`Усі · ${MARKET_TOTAL}`);
    expect(markup).toContain("Товар s1");
    expect(markup).toContain("Товар s2");
    expect(markup).not.toContain("Товар t1");
    // No chip row above the grid (the chips are in the filter panel); the brand itself has no
    // chip on its own page.
    expect(markup).not.toMatch(
      /<button[^>]*aria-label="Скинути фільтр: колекція SIL&#x27;"[^>]*>Колекція: SIL&#x27;/,
    );
    expect(markup).not.toContain("Скинути фільтр: бренд");
  });

  it("is not shown for a brand without collections: no button", () => {
    const markup = page("/?brand=gunia");
    expect(markup).not.toContain("collections-title");
    expect(markup).not.toContain("Колекції (");
    expect(markup).not.toContain("Усі · ");
  });

  it("is not shown when every collection of the brand is small; its cards are all there", () => {
    const small = [
      ...many("l", 20, () => "Lucky Humanoid"),
      ...many("m", 2, () => "Mini"),
    ];
    const markup = page(`/?brand=${encodeURIComponent(KEY)}`, small);
    expect(markup).not.toContain("collections-title");
    expect(markup).not.toContain("Колекції (");
    expect(markup).toContain("Товар l1");
    expect(markup).toContain("Товар m2");
  });

  it("?collection= of a small collection shows the brand's «Усі», with no chosen pill", () => {
    const markup = page(
      `/?brand=${encodeURIComponent(KEY)}&collection=${encodeURIComponent("lucky humanoid")}`,
    );
    expect(markup).toMatch(/aria-expanded="false"[^>]*>Колекції \(2\)/);
    expect(markup).not.toContain("Скинути фільтр: колекція");
    // «Усі»: the first cards of the brand (SIL'), not only Lucky Humanoid.
    expect(markup).toContain("Товар s1");
  });
});

describe("«Колекції (N)» / «Сховати колекції»", () => {
  const collections = collectionOptions(FEED, KEY);
  const props = (
    expanded: boolean,
    selected: string | undefined = undefined,
  ) => ({
    collections,
    total: MARKET_TOTAL,
    selected,
    onSelect: vi.fn<(key: string | null) => void>(),
    expanded,
    onToggle: vi.fn<() => void>(),
  });
  const html = (expanded: boolean, selected?: string) =>
    renderToString(<CollectionPillsView {...props(expanded, selected)} />);
  const buttons = (tree: ReactNode) =>
    elements(tree).filter((element) => element.type === "button");
  const pillsOf = (markup: string) =>
    [...markup.matchAll(/aria-pressed="(true|false)">([^<]+)<\/button>/g)].map(
      ([, pressed, text]) => `${pressed}:${text}`,
    );

  it("expanded: the same pills as before, «Усі · N» first, and «Сховати колекції»", () => {
    const markup = html(true);
    expect(pillsOf(markup)).toEqual([
      "true:Усі · 66",
      "false:SIL&#x27; · 22",
      "false:Tim Faden · 21",
    ]);
    expect(markup).toMatch(
      /aria-expanded="true" aria-controls="collections-list"[^>]*>Сховати колекції<svg[^>]*data-open="true"/,
    );
    // Text only: no photos, no monograms, no tiles in the block.
    expect(markup).not.toContain("<img");
  });

  it("collapsed: no pills, the arrow points down", () => {
    const markup = html(false);
    expect(pillsOf(markup)).toEqual([]);
    expect(markup).toMatch(
      /aria-expanded="false"[^>]*>Колекції \(2\)<svg[^>]*data-open="false"/,
    );
  });

  it("the button opens and closes: aria-expanded follows, the same button both times", () => {
    const closed = props(false);
    const closedTree = CollectionPillsView(closed);
    const [toggle] = buttons(closedTree);
    expect(toggle?.props["aria-expanded"]).toBe(false);
    (toggle?.props.onClick as () => void)();
    expect(closed.onToggle).toHaveBeenCalledTimes(1);

    const open = props(true);
    const [openToggle] = buttons(CollectionPillsView(open));
    expect(openToggle?.props["aria-expanded"]).toBe(true);
    expect(openToggle?.props["aria-controls"]).toBe("collections-list");
    (openToggle?.props.onClick as () => void)();
    expect(open.onToggle).toHaveBeenCalledTimes(1);
  });

  it("a pill in the open block selects its collection; the block does not close itself", () => {
    const open = props(true);
    const tree = CollectionPillsView(open);
    const sil = buttons(tree).find(
      (button) => button.props.children === "SIL' · 22",
    );
    (sil?.props.onClick as () => void)();
    expect(open.onSelect).toHaveBeenCalledWith("sil'");
    expect(open.onToggle).not.toHaveBeenCalled();
  });

  it("collapsed with a chosen collection: one filled pill whose ✕ clears it", () => {
    const closed = props(false, "sil'");
    const chosen = buttons(CollectionPillsView(closed)).find(
      (button) =>
        button.props["aria-label"] === "Скинути фільтр: колекція SIL'",
    );
    expect(String(chosen?.props.className)).toMatch(/_chosen/);
    (chosen?.props.onClick as () => void)();
    expect(closed.onSelect).toHaveBeenCalledWith(null);
    // Open: the chosen one is a pressed pill in the list, not a pill with ✕.
    const markup = html(true, "sil'");
    expect(markup).not.toContain("Скинути фільтр");
    expect(pillsOf(markup)).toContain("true:SIL&#x27; · 22");
  });

  it("no collections: nothing", () => {
    expect(
      CollectionPillsView({ ...props(false), collections: [] }),
    ).toBeNull();
  });
});

describe("«Бренди» on the home page: a marketplace is one tile", () => {
  it("a marketplace is one tile with all its cards; its collections are not tiles", () => {
    const markup = page("/");
    expect(markup).toContain('aria-label="Бренд Маркет Свої, 66 товарів"');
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
    // The brand name is a link to the brand's site.
    const brand = markup.indexOf(`>${MARKET}</a>`);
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

describe("«Вподобане» keeps working with old saved cards", () => {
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
});
