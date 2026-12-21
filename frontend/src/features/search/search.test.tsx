import { afterEach, describe, expect, it, vi } from "vitest";
import { readFileSync } from "node:fs";
import { CatalogPage } from "../catalog/CatalogPage";
import { renderToString } from "react-dom/server";
import { MemoryRouter } from "react-router";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type {
  PopularProduct,
  BrandSummary,
  FeedCard,
  SearchPageResponse,
  SearchSuggestions,
} from "../../api/types";
import {
  headerTexts,
  paginationTexts,
  searchTexts as t,
} from "../../shared/messages";
import { pageInUrl, PAGE_SIZE } from "../../shared/pagination";
import { brokenStorage, memoryStorage } from "../../shared/testStorage";
import { BuyerHeaderView } from "../../shared/BuyerHeader";
import { highlight } from "./highlight";
import {
  addRecent,
  readRecent,
  removeRecent,
  RECENT_MAX,
} from "./recentSearches";
import {
  headerSearchEscape,
  headerSearchTarget,
  isOutside,
  panelShown,
  shownQuery,
  SuggestionsView,
} from "./HeaderSearch";
import {
  CLOSED,
  enterTarget,
  isEmpty,
  recentQueryOf,
  searchBoxReducer,
  searchOptions,
  type SearchBoxState,
} from "./searchBoxState";
import {
  apiQuery,
  isSearchable,
  searchUrl,
  chosenSortOf,
  withChosenSort,
} from "./searchParams";
import { createDebouncer, SUGGEST_DEBOUNCE_MS } from "./useDebouncedValue";
import { feedQueryKey } from "../../shared/feedQuery";
import { feedSignalsKey } from "../feed/feedSignals";
import {
  POPULAR_COUNT,
  POPULAR_PLACE,
  popularProducts,
} from "./popularProducts";
import {
  EmptyResults,
  facetOptions,
  sameSearchText,
  SearchPage,
} from "./SearchPage";

/** One fixed seed: the page's API key (and the cache the tests fill) is predictable. */
const SEED = 7;
vi.mock("../catalog/catalog", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../catalog/catalog")>()),
  // vi.mock runs before the consts of this file: the same number as SEED.
  newShuffleSeed: () => 7,
}));

const card = (id: string, name = `Сукня ${id}`): FeedCard => ({
  id,
  name,
  brandName: "Gepur",
  priceUah: 1899,
  photoUrl: "https://img.example/x.jpg",
  productUrl: "https://brand.example/x",
  category: "dresses",
});

const SUGGESTIONS: SearchSuggestions = {
  queries: ["сукня міді", "сукня плісе"],
  brands: [{ key: "gepur", name: "Gepur", collection: null, productCount: 12 }],
  categories: [{ key: "dresses", count: 7 }],
  products: [card("a", "Сукня міді плісе"), card("b"), card("c"), card("d")],
  total: 42,
};

const open = (query: string): SearchBoxState => ({
  open: true,
  query,
  active: -1,
});

describe("the header search: suggestions, keys, Esc, click outside", () => {
  it("focus opens the panel, Esc closes it and keeps the text; typing opens it again", () => {
    const focused = searchBoxReducer(CLOSED, { type: "open" });
    expect(focused).toEqual({ open: true, query: "", active: -1 });
    const typed = searchBoxReducer(CLOSED, { type: "type", query: "сук" });
    expect(typed).toEqual({ open: true, query: "сук", active: -1 });
    expect(
      searchBoxReducer(typed, { type: "key", key: "Escape", count: 3 }),
    ).toEqual({ open: false, query: "сук", active: -1 });
    expect(searchBoxReducer(typed, { type: "close" })).toEqual({
      open: false,
      query: "сук",
      active: -1,
    });
    // A new URL puts its query in the field, closed.
    expect(searchBoxReducer(typed, { type: "set", query: "худі" })).toEqual({
      open: false,
      query: "худі",
      active: -1,
    });
  });

  it("Esc closes the panel first, then clears the field, then is left alone", () => {
    expect(headerSearchEscape(open("сукня"))).toBe("close");
    expect(headerSearchEscape({ ...open("сукня"), open: false })).toBe("clear");
    expect(headerSearchEscape(CLOSED)).toBeNull();
  });

  it("a click outside closes the panel; a click inside (field, chips, «Назад») does not", () => {
    const inside = { id: "chip" };
    const root = { contains: (node: unknown) => node === inside };
    expect(isOutside(root, inside)).toBe(false);
    expect(isOutside(root, { id: "page" })).toBe(true);
    expect(isOutside(null, { id: "page" })).toBe(true);
  });

  it("↓ and ↑ move through the rows and wrap; typing leaves the rows", () => {
    let state = open("сук");
    state = searchBoxReducer(state, {
      type: "key",
      key: "ArrowDown",
      count: 3,
    });
    expect(state.active).toBe(0);
    state = searchBoxReducer(state, { type: "key", key: "ArrowUp", count: 3 });
    expect(state.active).toBe(2);
    state = searchBoxReducer(state, {
      type: "key",
      key: "ArrowDown",
      count: 3,
    });
    expect(state.active).toBe(0);
    expect(
      searchBoxReducer(state, { type: "type", query: "сукн" }).active,
    ).toBe(-1);
    expect(searchBoxReducer(state, { type: "clear" })).toMatchObject({
      query: "",
      active: -1,
    });
  });

  it("Enter opens the highlighted row, else /search?q=…; nothing for a too short query", () => {
    const options = searchOptions("сукня", SUGGESTIONS, []);
    expect(enterTarget({ ...open("сукня"), active: 0 }, options)?.href).toBe(
      searchUrl("сукня міді"),
    );
    expect(enterTarget(open("сукня"), options)?.href).toBe(
      "/search?q=%D1%81%D1%83%D0%BA%D0%BD%D1%8F",
    );
    expect(enterTarget(open("с"), [])).toBeNull();
  });

  it("rows: completions, «Категорії і бренди», 3 products, «Усі N результатів →»", () => {
    const options = searchOptions("  сукня  ", SUGGESTIONS, []);
    expect(options.map((o) => o.kind)).toEqual([
      "query",
      "query",
      "category",
      "brand",
      "product",
      "product",
      "product",
      "all",
    ]);
    // A category keeps the query on /search; a brand opens its page.
    expect(options[2]?.href).toBe(
      "/search?q=%D1%81%D1%83%D0%BA%D0%BD%D1%8F&category=dresses",
    );
    expect(options[3]?.href).toBe("/?brand=gepur");
    // A product opens its card on /search.
    expect(options[4]?.href).toBe(
      "/search?q=%D1%81%D1%83%D0%BA%D0%BD%D1%8F&product=a",
    );
    const all = options[7];
    expect(all?.kind === "all" && all.total).toBe(42);
    expect(t.allResults(42)).toBe("Усі 42 результати →");
    expect(t.allResults(21)).toBe("Усі 21 результат →");
    expect(recentQueryOf(options[0]!, "сукня")).toBe("сукня міді");
    expect(recentQueryOf(options[4]!, "сукня")).toBe("сукня");
    expect(recentQueryOf(options[3]!, "сукня")).toBeNull();
  });

  it("a collection of a marketplace opens its brand page with the collection", () => {
    const options = searchOptions(
      "minnim",
      {
        queries: [],
        brands: [
          {
            key: "всі. свої",
            name: "Всі. Свої",
            collection: "MINNIM",
            productCount: 4,
          },
        ],
        categories: [],
        products: [],
        total: 4,
      },
      [],
    );
    expect(options[0]?.href).toContain("collection=minnim");
  });

  it("an empty field shows the recent searches; one letter shows nothing; nothing found shows no rows", () => {
    expect(
      searchOptions("", undefined, ["худі", "gepur"]).map((o) => o.kind),
    ).toEqual(["recent", "recent"]);
    expect(searchOptions("с", SUGGESTIONS, ["худі"])).toEqual([]);
    const none = {
      queries: [],
      brands: [],
      categories: [],
      products: [],
      total: 0,
    };
    expect(isEmpty(none)).toBe(true);
    expect(searchOptions("ццц", none, [])).toEqual([]);
    expect(panelShown(open("с"), [])).toBe(false);
    expect(panelShown(open(""), ["худі"])).toBe(true);
    expect(panelShown(open("ху"), [])).toBe(true);
    expect(panelShown({ ...open("ху"), open: false }, [])).toBe(false);
  });

  it("the panel is a listbox: grouped options, the completion in bold, chips, thumbnails", () => {
    const options = searchOptions("сукня", SUGGESTIONS, []);
    const html = renderToString(
      <SuggestionsView
        query="сукня"
        active={2}
        listId="l"
        optionId={(index) => `o-${index}`}
        options={options}
        status="ready"
        onHover={vi.fn()}
        onChoose={vi.fn()}
        onRemoveRecent={vi.fn()}
      />,
    );
    expect(html).toMatch(/role="listbox"/);
    expect(html).toMatch(/id="o-2"[^>]*role="option"[^>]*aria-selected="true"/);
    expect(html).toContain(`aria-label="${t.queries}"`);
    expect(html).toContain(`aria-label="${t.chips}"`);
    expect(html).toContain(`aria-label="${t.products}"`);
    // «сукня» as typed, « міді» — what the suggestion adds — in bold.
    expect(html).toMatch(/<span>сукня<\/span><strong[^>]*> міді<\/strong>/);
    expect(html).toContain(t.allResults(42));
    expect(html.match(/<img/g)).toHaveLength(3);
  });

  it("nothing found: «Нічого не знайдено, спробуй інше слово»", () => {
    const html = renderToString(
      <SuggestionsView
        query="ццц"
        active={-1}
        listId="l"
        optionId={(index) => `o-${index}`}
        options={[]}
        status="empty"
        onHover={vi.fn()}
        onChoose={vi.fn()}
        onRemoveRecent={vi.fn()}
      />,
    );
    expect(t.nothingFound).toBe("Нічого не знайдено, спробуй інше слово");
    expect(html).toContain(t.nothingFound);
  });

  it("the recent searches each have ✕", () => {
    const html = renderToString(
      <SuggestionsView
        query=""
        active={-1}
        listId="l"
        optionId={(index) => `o-${index}`}
        options={searchOptions("", undefined, ["худі"])}
        status="recent"
        onHover={vi.fn()}
        onChoose={vi.fn()}
        onRemoveRecent={vi.fn()}
      />,
    );
    expect(html).toContain(t.recent);
    expect(html).toContain(t.removeRecent("худі"));
  });

  it("the header: the search field under the logo, a combobox, «Знайти»; no magnifier by the icons", () => {
    const html = renderHeader("/");
    expect(html).toMatch(/<form[^>]*role="search"/);
    expect(html).toMatch(
      new RegExp(
        `<input[^>]*type="search"[^>]*role="combobox"[^>]*aria-label="${t.fieldLabel}"[^>]*aria-expanded="false"[^>]*aria-controls="[^"]+"`,
      ),
    );
    expect(t.fieldPlaceholder).toBe("Пошук одягу чи бренду");
    expect(html).toContain(`placeholder="${t.fieldPlaceholder}"`);
    expect(html).toMatch(/<button type="submit"[^>]*>Знайти<\/button>/);
    // After the logo and before the icons in the markup (centre, under the logo).
    const field = html.indexOf('role="search"');
    expect(field).toBeGreaterThan(
      html.indexOf(`aria-label="${headerTexts.logoLabel}"`),
    );
    expect(field).toBeLessThan(
      html.indexOf(`aria-label="${headerTexts.navLabel}"`),
    );
    // ☰ and «Каталог» stay left, before the logo, without the field.
    const cats = html.indexOf("_cats");
    expect(cats).toBeLessThan(
      html.indexOf(`aria-label="${headerTexts.logoLabel}"`),
    );
    // No search dialog behind a magnifier (the city picker's card is a dialog of its own).
    expect(html).not.toMatch(/aria-haspopup="dialog"[^>]*aria-label="Пошук"/);
    const nav = html.slice(
      html.indexOf(`aria-label="${headerTexts.navLabel}"`),
    );
    expect(nav).not.toContain(`aria-label="${t.submit}"`);
  });

  it("on /search the field shows the current query; elsewhere it is empty", () => {
    expect(renderHeader("/search?q=%D1%85%D1%83%D0%B4%D1%96")).toMatch(
      /<input[^>]*type="search"[^>]*value="худі"/,
    );
    expect(renderHeader("/")).toMatch(/<input[^>]*type="search"[^>]*value=""/);
    expect(renderHeader("/")).not.toContain(`aria-label="${t.clear}"`);
    expect(renderHeader("/search?q=sukni")).toContain(
      `aria-label="${t.clear}"`,
    );
    expect(shownQuery("/search", "?q=сукня&sort=new")).toBe("сукня");
    expect(shownQuery("/catalog", "?q=сукня")).toBe("");
  });

  it("Enter or «Знайти» goes to /search?q=…; an empty query goes nowhere", () => {
    expect(headerSearchTarget("  лляна   сукня ")).toBe(
      "/search?q=%D0%BB%D0%BB%D1%8F%D0%BD%D0%B0+%D1%81%D1%83%D0%BA%D0%BD%D1%8F",
    );
    expect(headerSearchTarget("gunia")).toBe("/search?q=gunia");
    expect(headerSearchTarget("")).toBeNull();
    expect(headerSearchTarget("   ")).toBeNull();
  });

  it("the look: a light pill under the logo, gold «Знайти», full screen with «Назад» under 1024px", () => {
    const fieldCss = readFileSync(
      "src/features/search/HeaderSearch.module.css",
      "utf8",
    );
    expect(fieldCss).toMatch(
      /\.root \{[^}]*width: min\(var\(--header-search-width\), 100%\);/,
    );
    // Laptop: taller, larger text and 🔍 (tokens.css --header-search-*).
    expect(fieldCss).toMatch(
      /@media \(min-width: 1024px\) \{\s*\.search \{\s*height: var\(--header-search-height\);/,
    );
    expect(fieldCss).toMatch(
      /\.search \{[^}]*border-radius: 8px;[^}]*background-color: var\(--color-white\);/,
    );
    expect(fieldCss).toMatch(
      /\.search \.find \{[^}]*border-radius: 6px;[^}]*background-color: var\(--header-find-background\);[^}]*color: var\(--header-find-text\);/,
    );
    // «Знайти»: the gold of FULLA+ with dark text, a darker gold on hover, a dark ring.
    expect(fieldCss).toMatch(
      /\.search \.find:hover \{[^}]*background-color: var\(--header-find-background-hover\);[^}]*color: var\(--header-find-text\);/,
    );
    const tokens = readFileSync("src/shared/tokens.css", "utf8");
    expect(tokens).toContain("--color-sage: #3f6b3a;");
    expect(tokens).toContain("--color-sage-hover: #335a2f;");
    expect(tokens).toContain("--color-on-sage: var(--color-fixed-white);");
    expect(tokens).toContain("--header-find-background: var(--color-gold);");
    expect(tokens).toContain(
      "--header-find-background-hover: var(--color-gold-hover);",
    );
    expect(tokens).toContain("--header-find-text: var(--header-on-gold);");
    expect(fieldCss).toMatch(
      /\.search \.find:focus-visible \{\s*outline: var\(--focus-ring-width\) solid var\(--header-on-gold\);/,
    );
    // Sage stays (the carousel's dot, confirmations, /returns).
    expect(tokens).toContain("--search-find-background: var(--color-sage);");
    expect(tokens).not.toContain("#4fa34a");
    expect(fieldCss).toMatch(
      /@media \(max-width: 1023px\)[\s\S]*\.root\[data-open\] \{[^}]*position: fixed;[^}]*inset: 0;/,
    );
    expect(fieldCss).toMatch(
      /\.root\[data-open\] \.search \.back \{\s*display: inline-flex;/,
    );
    // Tokens only: no colour literals.
    expect(fieldCss).not.toMatch(/#[0-9a-f]{3,6}\b/i);
    const headerCss = readFileSync("src/shared/BuyerHeader.module.css", "utf8");
    expect(headerCss).toMatch(
      /"cats logo menu"\s+"search search search"\s+"nav nav nav"/,
    );
    expect(headerCss).toMatch(/"cats logo shop"\s+"search search search"/);
    expect(headerCss).toMatch(
      /"menu logo cats \. search \. prefs"\s+"menu logo cats \. search \. shop"/,
    );
  });

  it("the logo is small: 48px on a phone and tablet, 66px on a laptop", () => {
    const headerCss = readFileSync("src/shared/BuyerHeader.module.css", "utf8");
    expect(headerCss).toMatch(/--header-logo-height: 48px;/);
    expect(headerCss).toMatch(
      /@media \(min-width: 1024px\) \{\s*\.header \{[^}]*--header-logo-height: 92px;/,
    );
    const feedCss = readFileSync(
      "src/features/feed/FeedPage.module.css",
      "utf8",
    );
    expect(feedCss).toMatch(
      /--feed-header: calc\(var\(--header-compact-offset\) \+ var\(--space-half\)\);/,
    );
  });
});

function renderHeader(url: string): string {
  return renderToString(
    <MemoryRouter initialEntries={[url]}>
      <BuyerHeaderView
        mode="full"
        enter={null}
        content={{
          pathname: url.split("?")[0] ?? url,
          city: { kind: "all" },
          onCity: vi.fn(),
          language: "UA",
          onLanguage: vi.fn(),
          newFavorites: 0,
        }}
        reveal={false}
        panelId="header-panel"
        fullHeight={128}
        barHeight={48}
        animating={false}
        reduceMotion
        onToggle={vi.fn()}
        onLogo={vi.fn()}
      />
    </MemoryRouter>,
  );
}

describe("debounce: one request for a burst of keys", () => {
  afterEach(() => vi.useRealTimers());

  it("calls back once, 200 ms after the last key, with the last value", () => {
    expect(SUGGEST_DEBOUNCE_MS).toBe(200);
    vi.useFakeTimers();
    const settle = vi.fn();
    const debouncer = createDebouncer<string>(SUGGEST_DEBOUNCE_MS, settle);
    debouncer.push("с");
    vi.advanceTimersByTime(100);
    debouncer.push("су");
    vi.advanceTimersByTime(100);
    debouncer.push("сук");
    vi.advanceTimersByTime(199);
    expect(settle).not.toHaveBeenCalled();
    vi.advanceTimersByTime(1);
    expect(settle).toHaveBeenCalledTimes(1);
    expect(settle).toHaveBeenCalledWith("сук");
  });
});

describe("recent searches (localStorage via shared/storage.ts)", () => {
  it("newest first, each query once (any case), at most 5, removable", () => {
    const storage = memoryStorage();
    for (const q of ["худі", "сукня", "ХУДІ", "a1", "a2", "a3", "a4"])
      addRecent(q, storage);
    const list = readRecent(storage);
    expect(list).toHaveLength(RECENT_MAX);
    expect(list[0]).toBe("a4");
    expect(list.filter((q) => q.toLowerCase() === "худі")).toHaveLength(1);
    expect(removeRecent("a4", storage)[0]).toBe("a3");
  });

  it("a blocked storage just remembers nothing", () => {
    expect(addRecent("худі", brokenStorage())).toEqual([]);
    expect(readRecent(brokenStorage())).toEqual([]);
  });
});

describe("the highlight of the match", () => {
  it("marks the typed words without case or apostrophes", () => {
    expect(highlight("Сукня міді", "СУКН")).toEqual([
      { text: "Сукн", match: true },
      { text: "я міді", match: false },
    ]);
    expect(
      highlight("М'ятна сорочка", "мят")
        .filter((s) => s.match)
        .map((s) => s.text),
    ).toEqual(["М'ят"]);
    expect(highlight("Сукня", "с")).toEqual([{ text: "Сукня", match: false }]);
  });
});

describe("/search: the query and the filters live in the URL", () => {
  it("the API query carries q, the filters, colours and the sort, never ?product=", () => {
    const params = new URLSearchParams(
      "q=сукня&category=dresses&brand=gepur&size=S&color=бежевий&minPrice=100&maxPrice=2000&sort=price_asc&product=x",
    );
    const query = apiQuery(params, 2, 36, SEED);
    expect(query.get("q")).toBe("сукня");
    expect(query.getAll("category")).toEqual(["dresses"]);
    expect(query.getAll("brand")).toEqual(["gepur"]);
    expect(query.getAll("size")).toEqual(["S"]);
    expect(query.getAll("color")).toEqual(["бежевий"]);
    expect(query.get("minPrice")).toBe("100");
    expect(query.get("sort")).toBe("price_asc");
    // A chosen order sends no seed.
    expect(query.has("seed")).toBe(false);
    expect(query.get("page")).toBe("2");
    expect(query.get("pageSize")).toBe("36");
    expect(query.has("cursor")).toBe(false);
    expect(query.get("product")).toBeNull();
  });

  it("?gender= of a «Каталог» link keeps the search in that section", () => {
    const params = new URLSearchParams(
      "gender=women&category=outerwear&q=пухов",
    );
    const query = apiQuery(params, 1, 36, SEED);
    expect(query.get("gender")).toBe("women");
    expect(query.getAll("category")).toEqual(["outerwear"]);
    expect(
      apiQuery(new URLSearchParams("q=пухов"), 1, 36, SEED).has("gender"),
    ).toBe(false);
  });

  it("no ?sort= chosen: sort=random with the page load's seed, which never goes in the URL", () => {
    let params = new URLSearchParams("q=сукня&page=2");
    expect(chosenSortOf(params)).toBeNull();
    const query = apiQuery(params, 2, 36, 4294967295);
    expect(query.get("sort")).toBe("random");
    expect(query.get("seed")).toBe("4294967295");
    // ?page= keeps the seed: the same order on every page.
    expect(apiQuery(params, 3, 36, 4294967295).get("seed")).toBe("4294967295");
    // An old ?sort=relevance or nonsense: still the random order.
    expect(
      apiQuery(new URLSearchParams("q=сукня&sort=relevance"), 1, 36, 1).get(
        "sort",
      ),
    ).toBe("random");
    params = withChosenSort(params, "newest");
    expect(params.get("sort")).toBe("newest");
    expect(params.has("seed")).toBe(false);
    expect(apiQuery(params, 1, 36, 1).get("sort")).toBe("newest");
    // «Сортування» (no choice) again: back to the random order.
    expect(withChosenSort(params, null).has("sort")).toBe(false);
  });

  it("the page asks for sort=random with its seed when nothing is chosen, else the chosen sort", () => {
    const keys = (url: string) => {
      const client = new QueryClient();
      renderToString(
        <QueryClientProvider client={client}>
          <MemoryRouter initialEntries={[url]}>
            <SearchPage />
          </MemoryRouter>
        </QueryClientProvider>,
      );
      return client
        .getQueryCache()
        .getAll()
        .map((query) => query.queryKey)
        .filter((key) => key[0] === "search")
        .map((key) => new URLSearchParams(String(key[1])));
    };
    const [random] = keys("/search?q=сукня&page=2");
    expect(random?.get("sort")).toBe("random");
    expect(random?.get("seed")).toBe(String(SEED));
    const [chosen] = keys("/search?q=сукня&sort=price_desc");
    expect(chosen?.get("sort")).toBe("price_desc");
    expect(chosen?.has("seed")).toBe(false);
  });

  it("a new query gets a clean URL; at least 2 letters", () => {
    expect(searchUrl("  Худі  оверсайз ")).toBe(
      "/search?q=%D0%A5%D1%83%D0%B4%D1%96+%D0%BE%D0%B2%D0%B5%D1%80%D1%81%D0%B0%D0%B9%D0%B7",
    );
    expect(isSearchable("a")).toBe(false);
    expect(isSearchable(" ' ")).toBe(false);
    expect(isSearchable("ok")).toBe(true);
  });

  it("the server's facets become the panel's options, sizes in size order", () => {
    const options = facetOptions({
      brands: [{ key: "gepur", label: "Gepur", count: 2 }],
      categories: [
        { key: "knitwear", count: 1 },
        { key: "dresses", count: 3 },
      ],
      sizes: [
        { key: "XL", count: 1 },
        { key: "S", count: 2 },
      ],
      colors: [
        { key: "beige", count: 1 },
        // an unknown key (an older server) is dropped
        { key: "no-such" as "beige", count: 5 },
      ],
      price: { min: 100, max: 2000 },
    });
    expect(options.categories?.map((c) => c.key)).toEqual([
      "knitwear",
      "dresses",
    ]); // the fixed category order
    expect(options.sizes?.map((s) => s.key)).toEqual(["S", "XL"]);
    expect(options.colors).toEqual([
      { key: "beige", label: "Бежевий", count: 1 },
    ]);
    expect(facetOptions(undefined).brands).toBeNull();
  });
});

function renderSearch(
  url: string,
  response?: SearchPageResponse,
  brands?: BrandSummary[],
  /** The catalogue's feed and the likes of 24 h (popular products); left out = still loading. */
  popular?: { feed: FeedCard[]; likes?: PopularProduct[] },
) {
  const client = new QueryClient();
  if (brands !== undefined) client.setQueryData(["brands"], brands);
  if (popular !== undefined) {
    client.setQueryData(feedQueryKey, {
      items: popular.feed,
      total: popular.feed.length,
      complete: true,
    });
    client.setQueryData(feedSignalsKey(POPULAR_PLACE), {
      season: "WINTER",
      weather: null,
      rain: false,
      popular: popular.likes ?? [],
    });
  }
  if (response !== undefined) {
    const params = new URL(`http://x${url}`).searchParams;
    params.delete("product");
    client.setQueryData(
      [
        "search",
        apiQuery(params, pageInUrl(params), PAGE_SIZE, SEED).toString(),
      ],
      response,
    );
  }
  return renderToString(
    <QueryClientProvider client={client}>
      <MemoryRouter initialEntries={[url]}>
        <SearchPage />
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

describe("the page /search", () => {
  const facets = {
    brands: [],
    categories: [],
    sizes: [],
    colors: [],
    price: null,
  };

  it("shows «Знайдено N товарів», the grid of the catalogue and the sort", () => {
    const html = renderSearch("/search?q=сукня&sort=price_asc", {
      items: [card("a"), card("b")],
      page: 1,
      pageSize: 36,
      totalItems: 80,
      totalPages: 3,
      facets,
    });
    expect(html).toContain(t.resultsFor("сукня"));
    expect(html).toContain(t.found(80));
    expect(html).toContain("Сукня a");
    expect(html).toMatch(/<option value="price_asc" selected=""/);
    // Numbered pages instead of «Показати ще» / the endless scroll.
    expect(html).toContain("data-next-page");
    expect(html).toContain(paginationTexts.shown(1, 36, 80));
    expect(html).not.toContain("Показати ще");
  });

  const brandSummary = (
    name: string,
    productCount: number,
    logo: Partial<BrandSummary> = {},
  ): BrandSummary => ({
    key: name.toLowerCase(),
    name,
    logoUrl: null,
    productCount,
    ...logo,
  });
  const nothingFound = (brands?: BrandSummary[]) =>
    renderSearch(
      "/search?q=zzzz",
      {
        items: [],
        page: 1,
        pageSize: 36,
        totalItems: 0,
        totalPages: 0,
        facets,
      },
      brands,
    );

  it("nothing found (no filters): no «Пошук: …» heading, no «Фільтри», no sort; the hedgehog's card first, its title the one h1", () => {
    const html = nothingFound();
    expect(html).not.toContain("Пошук:");
    expect(html).not.toContain("Нічого не знайдено<");
    expect(html).not.toContain(t.resultsFor("zzzz"));
    expect(html).not.toContain(t.found(0));
    // Nothing to filter: no «Фільтри» button.
    expect(html).not.toContain('aria-controls="search-filters"');
    expect(html).not.toContain("<select");
    // One h1: «Їжачок нічого не знайшов», the card at the top of the page.
    expect(html.match(/<h1[\s>]/g)).toHaveLength(1);
    expect(html).toMatch(
      new RegExp(
        `<h1 id="search-empty-heading"[^>]*_emptyCardTitle_[^>]*>${t.emptyCardTitle}</h1>`,
      ),
    );
    const page = /<div class="[^"]*_page_[^"]*">(.*)/.exec(html)?.[1] ?? "";
    expect(page.startsWith('<div class="')).toBe(true);
    expect(page).toMatch(
      /^<div class="[^"]*_catalog_[^"]*"[^>]*><section class="[^"]*_empty_/,
    );
    // Read out when the result comes in; no «Скинути фільтри».
    expect(html).toMatch(/<p id="search-empty-title"[^>]*role="status"/);
    expect(html).not.toContain(t.resetFilters);
  });

  it("nothing found because of the filters: «Фільтри · N» stays, «…з цими фільтрами…» and «Скинути фільтри»", () => {
    const html = renderSearch("/search?q=сукня&color=бежевий&size=S", {
      items: [],
      page: 1,
      pageSize: 36,
      totalItems: 0,
      totalPages: 0,
      facets,
    });
    expect(html).toContain('aria-controls="search-filters"');
    expect(html).toContain(t.emptyFilteredText("сукня"));
    expect(html).not.toContain(t.emptyCardText("сукня"));
    expect(html).toMatch(
      /<button type="button" class="[^"]*_emptyReset_[^"]*">Скинути фільтри<\/button>/,
    );
    expect(html.match(/<h1[\s>]/g)).toHaveLength(1);
    expect(html).toContain(t.emptyCardTitle);
    expect(html).not.toContain("Пошук:");
    expect(html).toContain(">Дивитися всі речі</a>");
  });

  it("results found: the page as before — «Результати за запитом…», the count, «Фільтри», the sort", () => {
    const html = renderSearch("/search?q=сукня", {
      items: [card("a")],
      page: 1,
      pageSize: 36,
      totalItems: 1,
      totalPages: 1,
      facets,
    });
    expect(html).toMatch(new RegExp(`<h1[^>]*>${t.resultsFor("сукня")}`));
    expect(html).toContain(t.found(1));
    expect(html).toContain('aria-controls="search-filters"');
    expect(html).toContain("<select");
    expect(html).not.toContain(t.emptyCardTitle);
    expect(html.match(/<h1[\s>]/g)).toHaveLength(1);
  });

  it("nothing found: the cherry «Дивитися всі речі» to the whole catalogue (/categories), in the middle", () => {
    const html = nothingFound();
    expect(html).toMatch(
      /_emptyActions_[^"]*"><a class="[^"]*_emptyAll_[^"]*" href="\/categories"[^>]*>Дивитися всі речі<\/a>/,
    );
    const css = readFileSync(
      "src/features/search/SearchPage.module.css",
      "utf8",
    );
    expect(css).toMatch(
      /\.emptyAll \{[^}]*background-color: var\(--hero-cta-background\);[^}]*color: var\(--hero-cta-text\);/,
    );
    // In the middle of the page, «Скинути фільтри» (if any) beside it.
    expect(css).toMatch(
      /\.emptyActions \{[^}]*flex-wrap: wrap;[^}]*justify-content: center;/,
    );
  });

  it("«Усі бренди →» right after «Популярні бренди», on its baseline, ~16px apart", () => {
    const html = nothingFound([
      { key: "gepur", name: "Gepur", logoUrl: null, productCount: 9 },
    ]);
    expect(html).toMatch(
      /<h2 class="[^"]*_popularTitle_[^"]*">Популярні бренди<\/h2><a class="[^"]*_allBrands_/,
    );
    const css = readFileSync(
      "src/features/search/SearchPage.module.css",
      "utf8",
    );
    expect(css).toMatch(
      /\.popularHead \{[^}]*flex-wrap: wrap;[^}]*align-items: baseline;[^}]*justify-content: flex-start;[^}]*gap: var\(--space-1\) var\(--space-2\);/,
    );
  });

  it("nothing found: the hedgehog's compact block (no card), the text with the query, no hints", () => {
    const html = nothingFound();
    expect(html).toMatch(/_emptyHero_/);
    expect(html).not.toMatch(/_emptyCard_/);
    expect(html).toMatch(
      /<img[^>]*_hedgehogImage_[^>]*src="[^"]*hedgehog-avatar/,
    );
    expect(html).toContain(t.emptyCardText("zzzz"));
    expect(html).not.toMatch(/_hint/);
  });

  it("nothing found: up to 6 popular brands as logo tiles and «Усі бренди →»", () => {
    const html = nothingFound([
      brandSummary("Gepur", 90, {
        logoUrl: "https://img.example/gepur.png",
        logoBackground: "#ffcfd6",
      }),
      brandSummary("Vsisvoi", 80, {
        logoUrl: "https://img.example/vsisvoi.png",
        logoBackground: "dark",
      }),
      brandSummary("Lileya", 70),
      brandSummary("A", 60),
      brandSummary("B", 50),
      brandSummary("C", 40),
      brandSummary("Rare", 1),
    ]);
    expect(html).toContain(t.popularBrands);
    expect(html).toMatch(
      /<a[^>]*_allBrands_[^>]*href="\/#brands"[^>]*>Усі бренди →<\/a>/,
    );
    const tiles = html.match(/<a[^>]*_brandTile_[^>]*>[\s\S]*?<\/a>/g) ?? [];
    expect(tiles).toHaveLength(6);
    expect(html).not.toContain(">Rare<");
    expect(tiles[0]).toContain('href="/?brand=gepur"');
    expect(tiles[0]).toContain('data-background="color"');
    expect(tiles[0]).toContain("--logo-box-bg:#ffcfd6");
    expect(tiles[0]).toContain('src="https://img.example/gepur.png"');
    expect(tiles[1]).toContain('data-background="dark"');
    // Without a logo: the name.
    expect(tiles[2]).toMatch(/_brandName_[^>]*>Lileya<\/span>/);
  });

  it("nothing found: the categories as plain text links", () => {
    const html = nothingFound();
    expect(html).toContain(t.popularCategories);
    const links = html.match(/<a[^>]*_categoryLink_[^>]*>[^<]*<\/a>/g) ?? [];
    expect(links.length).toBeGreaterThan(0);
    expect(links[0]).toMatch(/href="\/\?category=/);
    expect(
      renderToString(
        <MemoryRouter>
          <QueryClientProvider client={new QueryClient()}>
            <EmptyResults query="x" />
          </QueryClientProvider>
        </MemoryRouter>,
      ),
    ).toContain(t.emptyCardText("x"));
  });

  it("nothing found: the look (the compact hedgehog block, one rhythm of 40px)", () => {
    const css = readFileSync(
      "src/features/search/SearchPage.module.css",
      "utf8",
    );
    // No «ПОШУК: «запит»» heading over the card any more.
    expect(css).not.toMatch(/\.emptyQuery|\.emptyHeader|\.emptyNote/);
    const tokenCss = readFileSync("src/shared/tokens.css", "utf8");
    expect(tokenCss).toContain("--color-search-accent-text: #8a6a1c;");
    expect(tokenCss).toContain("--color-border-warm: #e3ded3;");
    // No white card around the hedgehog: centred on the page's own background.
    expect(css).not.toMatch(/\.emptyCard \{/);
    expect(css).toMatch(
      /\.emptyHero \{[^}]*flex-direction: column;[^}]*align-items: center;[^}]*text-align: center;/,
    );
    expect(css).toMatch(
      /\.hedgehog \{[^}]*width: 88px;[^}]*height: 88px;[^}]*border-radius: 50%/,
    );
    expect(css).toMatch(/\.emptyCardTitle \{[^}]*font-size: 28px;/);
    expect(css).toMatch(/\.categoryLinks \{[^}]*gap: [^;]*28px;/);
    // ~32px under the header, 40px between the sections, ~48px at the bottom.
    expect(css).toMatch(
      /\.empty \{[^}]*--empty-rhythm: 40px;[^}]*gap: var\(--empty-rhythm\);[^}]*padding-top: var\(--space-2\);[^}]*padding-bottom: var\(--space-2\);/,
    );
    expect(css).toMatch(/\.popular \{[^}]*gap: var\(--empty-rhythm, 40px\);/);
    expect(css).toMatch(
      /\.categoriesBlock \{[^}]*margin-top: calc\(var\(--space-4\) - var\(--empty-rhythm, 40px\)\);/,
    );
  });

  it("every heading of the page: one style, Montserrat 500, uppercase, 0.06em, 20–30px", () => {
    const css = readFileSync(
      "src/features/search/SearchPage.module.css",
      "utf8",
    );
    expect(css).toMatch(
      /\.heading \{[^}]*font-family: var\(--font-search-heading\);[^}]*font-size: var\(--font-size-search-heading\);[^}]*font-weight: 500;[^}]*letter-spacing: 0\.06em;[^}]*text-transform: uppercase;/,
    );
    // No second page-heading style (the empty state once had Unbounded of its own).
    expect(css).not.toMatch(/\.emptyHeading \{/);
    const tokenCss = readFileSync("src/shared/tokens.css", "utf8");
    expect(tokenCss).toContain(
      '@import "@fontsource/montserrat/cyrillic-500.css";',
    );
    expect(tokenCss).toContain(
      '@import "@fontsource/montserrat/latin-500.css";',
    );
    expect(tokenCss).toMatch(/--font-search-heading:\s*"Montserrat", "Inter"/);
    // Every <h1> of the page carries the class, except the hedgehog's card title: with nothing
    // found it is the page's h1 and keeps the card's own look.
    const page = readFileSync("src/features/search/SearchPage.tsx", "utf8");
    const h1 = page.match(/<h1[^>]*>/g) ?? [];
    expect(h1.length).toBeGreaterThan(0);
    for (const tag of h1) {
      if (tag.includes("styles.emptyCardTitle")) continue;
      expect(tag).toContain("styles.heading");
    }
  });

  it("the heading sits --space-2 under the header: no header margin on /search", () => {
    const header = readFileSync("src/shared/BuyerHeader.module.css", "utf8");
    expect(header).toMatch(
      /\.header\[data-search\] \{\s*margin-bottom: 0;\s*\}/,
    );
    const tsx = readFileSync("src/shared/BuyerHeader.tsx", "utf8");
    expect(tsx).toContain(
      'data-search={content.pathname === "/search" || undefined}',
    );
  });

  it("nothing found: the text in the card is always one line, «…» at the end, full text on hover", () => {
    const query = "дуже довгий запит ".repeat(10).trim();
    const html = renderToString(
      <MemoryRouter>
        <QueryClientProvider client={new QueryClient()}>
          <EmptyResults query={query} />
        </QueryClientProvider>
      </MemoryRouter>,
    );
    expect(html).toMatch(
      new RegExp(
        `<p id="search-empty-title" class="[^"]*_emptyTitle_[^"]*" title="${t.emptyCardText(query)}" role="status">`,
      ),
    );
    const css = readFileSync(
      "src/features/search/SearchPage.module.css",
      "utf8",
    );
    const title = /\.emptyTitle \{([^}]*)\}/.exec(css)?.[1] ?? "";
    for (const rule of [
      "white-space: nowrap;",
      "overflow: hidden;",
      "text-overflow: ellipsis;",
      "min-width: 0;",
    ]) {
      expect(title).toContain(rule);
    }
    expect(title).not.toContain("overflow-wrap");
    // Never wider than the page: «…» stays inside.
    expect(title).toContain("max-width: 100%;");
    const phone = css.slice(css.indexOf("@media (max-width: 767px)"));
    expect(phone).not.toMatch(/\.emptyTitle \{[^}]*white-space: normal/);
  });

  const nothingFoundWith = (feed: FeedCard[], likes?: PopularProduct[]) =>
    renderSearch(
      "/search?q=zzzz",
      {
        items: [],
        page: 1,
        pageSize: 36,
        totalItems: 0,
        totalPages: 0,
        facets,
      },
      undefined,
      { feed, likes },
    );

  it("nothing found: «Можливо, тобі сподобається» with the catalogue's tiles and «Усі товари →» to /categories", () => {
    const feed = Array.from({ length: 12 }, (_, i) => card(`p${i}`));
    const html = nothingFoundWith(feed);
    expect(html).toMatch(
      /<h2 id="search-popular-products" class="[^"]*_popularTitle_[^"]*">Можливо, тобі сподобається<\/h2><a class="[^"]*_allBrands_[^"]*"[^>]*href="\/categories"[^>]*>Усі товари →<\/a>/,
    );
    const row =
      /<ul class="[^"]*_productRow_[^"]*">([\s\S]*?)<\/ul>/.exec(html)?.[1] ??
      "";
    // 10 cards, each the catalogue's own tile (ProductTile in its tile layout).
    expect(row.match(/<li>/g)).toHaveLength(POPULAR_COUNT);
    expect(row).toContain("Сукня p0");
    expect(row).toMatch(/_tile_/);
    expect(row).not.toMatch(/_skeleton/);
    // The order of the page: the hedgehog, the products, the brands / categories.
    expect(html.indexOf(t.emptyCardTitle)).toBeLessThan(
      html.indexOf(t.youMayLike),
    );
    expect(html.indexOf(t.youMayLike)).toBeLessThan(
      html.indexOf(t.popularCategories),
    );
    expect(html.match(/<h1[\s>]/g)).toHaveLength(1);
  });

  it("nothing found: skeletons of the cards while the products load, never the full-screen hedgehog", () => {
    const html = nothingFound();
    expect(html).toContain(t.youMayLike);
    expect(html).toMatch(/aria-busy="true"/);
    const row =
      /<ul class="[^"]*_productRow_[^"]*">([\s\S]*?)<\/ul>/.exec(html)?.[1] ??
      "";
    expect(row.match(/_skeleton_/g)?.length).toBeGreaterThan(0);
    expect(html).toContain(t.emptyCardTitle);
  });

  it("nothing found: no products came — no «Можливо, тобі сподобається»", () => {
    const html = nothingFoundWith([]);
    expect(html).not.toContain(t.youMayLike);
    expect(html).not.toMatch(/_productRow_/);
    expect(html).toContain(t.emptyCardTitle);
    // Cards without a photo don't count.
    const noPhoto = { ...card("x"), photoUrl: "" };
    expect(nothingFoundWith([noPhoto])).not.toContain(t.youMayLike);
  });

  it("results found: no popular products row", () => {
    const html = renderSearch(
      "/search?q=сукня",
      {
        items: [card("a")],
        page: 1,
        pageSize: 36,
        totalItems: 1,
        totalPages: 1,
        facets,
      },
      undefined,
      { feed: [card("p1")] },
    );
    expect(html).not.toContain(t.youMayLike);
  });

  it("popular products: most liked first, then the newest; with a photo, one per model, 10 at most", () => {
    const at = (
      id: string,
      publishedAt: string,
      extra: Partial<FeedCard> = {},
    ) => ({
      ...card(id),
      publishedAt,
      ...extra,
    });
    const cards: FeedCard[] = [
      at("old", "2026-11-01T00:00:00Z"),
      at("new", "2026-12-10T00:00:00Z"),
      at("liked", "2026-10-01T00:00:00Z"),
      at("top", "2026-09-01T00:00:00Z"),
      at("nophoto", "2026-12-12T00:00:00Z", { photoUrl: " " }),
      at("blue", "2026-12-11T00:00:00Z", { modelKey: "m1" }),
      at("red", "2026-12-09T00:00:00Z", { modelKey: "m1" }),
    ];
    expect(
      popularProducts(cards, [
        { productId: "liked", likes: 3 },
        { productId: "top", likes: 9 },
      ]).map((c) => c.id),
    ).toEqual(["top", "liked", "blue", "new", "old"]);
    const many = Array.from({ length: 30 }, (_, i) => card(`c${i}`));
    expect(popularProducts(many, undefined)).toHaveLength(10);
  });

  it("the rows' layout: products 5 / 6 / 4 / 3 columns, a phone scrolls with snap; brands across the width", () => {
    const css = readFileSync(
      "src/features/search/SearchPage.module.css",
      "utf8",
    );
    expect(css).toMatch(
      /\.productRow \{[^}]*--row-columns: 5;[^}]*grid-template-columns: repeat\(var\(--row-columns\), minmax\(0, 1fr\)\);/,
    );
    expect(css).toMatch(
      /@media \(min-width: 1600px\) \{\s*\.productRow \{\s*--row-columns: 6;/,
    );
    const phone = css.slice(css.lastIndexOf("@media (max-width: 767px)"));
    expect(phone).toMatch(
      /\.productRow \{[^}]*display: flex;[^}]*overflow-x: auto;[^}]*scroll-snap-type: x mandatory;[^}]*scrollbar-width: none;/,
    );
    expect(phone).toMatch(
      /flex: 0 0 calc\(\(100% - 2 \* var\(--row-gap\)\) \/ 2\.2\);/,
    );
    expect(css).toMatch(
      /\.brandTiles \{[^}]*display: grid;[^}]*grid-template-columns: repeat\(6, minmax\(0, 1fr\)\);/,
    );
    expect(css).toMatch(
      /\.brandTiles \{\s*grid-template-columns: repeat\(auto-fit, minmax\(140px, 1fr\)\);/,
    );
    expect(/\.brandTile \{([^}]*)\}/.exec(css)?.[1]).not.toMatch(
      /\bwidth: 160px/,
    );
  });

  it("the filtered variant: «Скинути фільтри» beside «Дивитися всі речі»", () => {
    const html = renderSearch("/search?q=сукня&size=S", {
      items: [],
      page: 1,
      pageSize: 36,
      totalItems: 0,
      totalPages: 0,
      facets,
    });
    expect(html).toMatch(
      /_emptyActions_[^"]*"><a class="[^"]*_emptyAll_[^"]*" href="\/categories"[^>]*>Дивитися всі речі<\/a><button type="button" class="[^"]*_emptyReset_/,
    );
  });

  it("while loading: no heading text and no sort yet, so nothing switches when the result is in", () => {
    const html = renderSearch("/search?q=zzzz");
    expect(html).not.toContain(t.resultsFor("zzzz"));
    expect(html).not.toContain(t.emptyCardTitle);
    expect(html).not.toContain(t.emptyCardText("zzzz"));
    expect(html).not.toContain("<select");
    expect(html).toMatch(
      /<div class="[^"]*_headingPending_[^"]*" aria-hidden="true">\u00a0<\/div>/,
    );
  });

  it("the old results are kept only for the same query (another page, filter or sort)", () => {
    expect(sameSearchText("q=сукня&page=1", "q=сукня&page=2&sort=new")).toBe(
      true,
    );
    expect(sameSearchText("q=сукня&brand=gepur", "q=сукня")).toBe(true);
    expect(sameSearchText("q=сукня", "q=zzzz")).toBe(false);
    expect(sameSearchText(undefined, "q=zzzz")).toBe(false);
  });

  it("without a query: asks for one", () => {
    expect(renderSearch("/search")).toContain(t.noQuery);
  });

  it("a card from the URL (?product=) opens in the modal, as in the catalogue", () => {
    const html = renderSearch("/search?q=сукня&product=a", {
      items: [card("a", "Сукня міді плісе")],
      page: 1,
      pageSize: 36,
      totalItems: 1,
      totalPages: 1,
      facets,
    });
    expect(html.match(/Сукня міді плісе/g)?.length ?? 0).toBeGreaterThanOrEqual(
      1,
    );
  });
});

describe("/search looks like the catalogue (same width, grid and cards)", () => {
  const layout = readFileSync(
    new URL("../../shared/Layout.tsx", import.meta.url),
    "utf8",
  );
  const css = readFileSync(
    new URL("./SearchPage.module.css", import.meta.url),
    "utf8",
  );

  it("gets the layout's wide container, like / and /favorites", () => {
    expect(layout).toMatch(/pathname === "\/search" \|\|/);
  });

  it("has no container of its own: no width, max-width or side padding", () => {
    expect(css).not.toMatch(/(^|\s)(max-)?width:\s*min\(/m);
    expect(css).not.toMatch(/padding:[^;]*var\(--layout-gutter\)/);
  });

  it("the results are the catalogue's tiles in the catalogue's grid", () => {
    const facets = {
      brands: [],
      categories: [],
      sizes: [],
      colors: [],
      price: null,
    };
    const html = renderSearch("/search?q=сукня", {
      items: [card("a")],
      page: 1,
      pageSize: 36,
      totalItems: 1,
      totalPages: 1,
      facets,
    });
    const home = renderToString(
      <QueryClientProvider
        client={(() => {
          const c = new QueryClient();
          c.setQueryData(["feed"], { items: [card("a")] });
          return c;
        })()}
      >
        <MemoryRouter>
          <CatalogPage />
        </MemoryRouter>
      </QueryClientProvider>,
    );
    const gridClass = (markup: string) =>
      /<ul class="([^"]*_grid_[^"]*)"/.exec(markup)?.[1];
    const tileClass = (markup: string) =>
      /<article class="([^"]*)"/.exec(markup)?.[1];
    expect(gridClass(html)).toBeDefined();
    expect(gridClass(html)).toBe(gridClass(home));
    expect(tileClass(html)).toBeDefined();
    expect(tileClass(html)).toBe(tileClass(home));
  });
});
