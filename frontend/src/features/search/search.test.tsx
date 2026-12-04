import { afterEach, describe, expect, it, vi } from "vitest";
import { readFileSync } from "node:fs";
import { CatalogPage } from "../catalog/CatalogPage";
import { renderToString } from "react-dom/server";
import { MemoryRouter } from "react-router";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type {
  FeedCard,
  SearchPageResponse,
  SearchSuggestions,
} from "../../api/types";
import {
  headerTexts,
  paginationTexts,
  searchTexts as t,
} from "../../shared/messages.uk";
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
import { SearchBoxView } from "./SearchBox";
import {
  headerSearchKey,
  headerSearchTarget,
  shownQuery,
} from "./HeaderSearch";
import {
  CLOSED,
  enterTarget,
  recentQueryOf,
  searchBoxReducer,
  searchOptions,
  type SearchBoxState,
} from "./searchBoxState";
import {
  apiQuery,
  isSearchable,
  searchUrl,
  sortOf,
  withSort,
} from "./searchParams";
import { createDebouncer } from "./useDebouncedValue";
import { EmptyResults, facetOptions, SearchPage } from "./SearchPage";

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
  brands: [{ key: "gepur", name: "Gepur", collection: null, productCount: 12 }],
  categories: [{ key: "dresses", count: 7 }],
  products: [card("a", "Сукня міді плісе"), card("b")],
};

const open = (query: string): SearchBoxState => ({
  open: true,
  query,
  active: -1,
});

describe("the search box: open, close, keys", () => {
  it("opens empty and Escape (or ✕) closes it", () => {
    const opened = searchBoxReducer(CLOSED, { type: "open" });
    expect(opened).toEqual({ open: true, query: "", active: -1 });
    expect(
      searchBoxReducer(
        { ...opened, query: "сук" },
        { type: "key", key: "Escape", count: 3 },
      ),
    ).toEqual(CLOSED);
    expect(searchBoxReducer(opened, { type: "close" })).toEqual(CLOSED);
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

  it("Enter takes the highlighted row, else the results page; nothing for a too short query", () => {
    const options = searchOptions("сукня", SUGGESTIONS, []);
    expect(enterTarget({ ...open("сукня"), active: 0 }, options)?.href).toBe(
      "/?brand=gepur",
    );
    expect(enterTarget(open("сукня"), options)?.href).toBe(
      "/search?q=%D1%81%D1%83%D0%BA%D0%BD%D1%8F",
    );
    expect(enterTarget(open("с"), [])).toBeNull();
  });

  it("rows: brands, categories, products, then «show all»; a product opens its card on /search", () => {
    const options = searchOptions("  сукня  ", SUGGESTIONS, []);
    expect(options.map((o) => o.kind)).toEqual([
      "brand",
      "category",
      "product",
      "product",
      "all",
    ]);
    expect(options[1]?.href).toBe("/?category=dresses");
    expect(options[2]?.href).toBe(
      "/search?q=%D1%81%D1%83%D0%BA%D0%BD%D1%8F&product=a",
    );
    expect(recentQueryOf(options[2]!, "сукня")).toBe("сукня");
    expect(recentQueryOf(options[0]!, "сукня")).toBeNull();
  });

  it("a collection of a marketplace opens its brand page with the collection", () => {
    const options = searchOptions(
      "minnim",
      {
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
      },
      [],
    );
    expect(options[0]?.href).toContain("collection=minnim");
  });

  it("an empty field shows the recent searches; one letter shows nothing", () => {
    expect(
      searchOptions("", undefined, ["худі", "gepur"]).map((o) => o.kind),
    ).toEqual(["recent", "recent"]);
    expect(searchOptions("с", SUGGESTIONS, ["худі"])).toEqual([]);
  });

  it("the markup is an ARIA combobox with a listbox of grouped options and the match marked", () => {
    const options = searchOptions("сукня", SUGGESTIONS, []);
    const html = renderToString(
      <SearchBoxView
        state={{ ...open("сукня"), active: 2 }}
        options={options}
        status="ready"
        onType={vi.fn()}
        onClear={vi.fn()}
        onKey={vi.fn()}
        onHover={vi.fn()}
        onChoose={vi.fn()}
        onRemoveRecent={vi.fn()}
        onClose={vi.fn()}
      />,
    );
    expect(html).toMatch(/role="combobox"/);
    expect(html).toMatch(/aria-expanded="true"/);
    expect(html).toMatch(/role="listbox"/);
    expect(html).toMatch(/aria-activedescendant="[^"]*-option-2"/);
    expect(html).toMatch(/role="option"[^>]*aria-selected="true"/);
    expect(html).toContain(`aria-label="${t.brands}"`);
    expect(html).toContain(`aria-label="${t.products}"`);
    expect(html).toContain("<mark");
    expect(html).toContain(t.showAllFor("сукня"));
    expect(html).toContain(`aria-label="${t.clear}"`);
    expect(html).toContain('role="dialog"');
  });

  it("the empty field lists the recent searches, each with ✕", () => {
    const html = renderToString(
      <SearchBoxView
        state={open("")}
        options={searchOptions("", undefined, ["худі"])}
        status="idle"
        onType={vi.fn()}
        onClear={vi.fn()}
        onKey={vi.fn()}
        onHover={vi.fn()}
        onChoose={vi.fn()}
        onRemoveRecent={vi.fn()}
        onClose={vi.fn()}
      />,
    );
    expect(html).toContain(t.recent);
    expect(html).toContain(t.removeRecent("худі"));
    expect(html).not.toContain(`aria-label="${t.clear}"`);
  });

  it("the header has a search field left of the logo and no magnifier next to «Вподобане»", () => {
    const html = renderHeader("/");
    // A real field on the header: <form role="search"> with <input type="search">.
    expect(html).toMatch(/<form[^>]*role="search"/);
    expect(html).toMatch(
      new RegExp(
        `<input[^>]*type="search"[^>]*aria-label="${t.fieldLabel}"[^>]*placeholder="${t.fieldPlaceholder}"`,
      ),
    );
    expect(t.fieldLabel).toBe("Пошук");
    expect(t.fieldPlaceholder).toBe("Пошук одягу і брендів");
    // Before the logo and «Категорії» in the markup (left column, above them).
    const field = html.indexOf('role="search"');
    expect(field).toBeLessThan(
      html.indexOf(`aria-label="${headerTexts.logoLabel}"`),
    );
    expect(field).toBeLessThan(html.indexOf("_cats"));
    // The old magnifier button that opened the search box is gone.
    expect(html).not.toContain('aria-haspopup="dialog"');
    const nav = html.slice(
      html.indexOf(`aria-label="${headerTexts.navLabel}"`),
    );
    expect(nav).not.toContain(`aria-label="${t.open}"`);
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

  it("Enter goes to /search?q=…; an empty query goes nowhere", () => {
    expect(headerSearchTarget("  лляна   сукня ")).toBe(
      "/search?q=%D0%BB%D0%BB%D1%8F%D0%BD%D0%B0+%D1%81%D1%83%D0%BA%D0%BD%D1%8F",
    );
    expect(headerSearchTarget("gunia")).toBe("/search?q=gunia");
    expect(headerSearchTarget("")).toBeNull();
    expect(headerSearchTarget("   ")).toBeNull();
  });

  it("typing fills the field; Esc clears it; Enter with the typed text goes to /search?q=…", () => {
    // The field is controlled: every typed character becomes its value (onChange); keys other
    // than Esc are left to the browser.
    let value = "";
    for (const ch of "сукня") {
      const key = headerSearchKey(value, ch);
      expect(key.handled).toBe(false);
      value += ch;
    }
    expect(headerSearchTarget(value)).toBe(
      "/search?q=%D1%81%D1%83%D0%BA%D0%BD%D1%8F",
    );
    expect(headerSearchKey(value, "Escape")).toEqual({
      value: "",
      handled: true,
    });
    // Esc on an empty field is left alone (it may fold the expanded header).
    expect(headerSearchKey("", "Escape").handled).toBe(false);
  });

  it("the field is visible: 40px high, never width 0, hidden, transparent or click-through", () => {
    const fieldCss = readFileSync(
      "src/features/search/HeaderSearch.module.css",
      "utf8",
    );
    const headerCss = readFileSync("src/shared/BuyerHeader.module.css", "utf8");
    for (const css of [fieldCss, headerCss]) {
      const search = [...css.matchAll(/\.search[^{]*\{([^}]*)\}/g)]
        .map((m) => m[1])
        .join("\n");
      expect(search).not.toMatch(/(^|[^-])width: 0/);
      expect(search).not.toMatch(/display: none/);
      expect(search).not.toMatch(/opacity: 0;/);
      expect(search).not.toMatch(/pointer-events: none/);
    }
    expect(fieldCss).toMatch(/\.search \{[^}]*height: 40px;/);
    // As wide as «Категорії | Фільтри»: stretched across their column, no width of its own.
    expect(headerCss).toMatch(
      /\.search \{\s*align-self: stretch;\s*contain: inline-size;\s*\}/,
    );
  });

  it("the field's look: gold underline like «Категорії», light text, gold caret, brighter on focus", () => {
    const fieldCss = readFileSync(
      "src/features/search/HeaderSearch.module.css",
      "utf8",
    );
    expect(fieldCss).toMatch(
      /border-bottom: var\(--border-width\) solid\s+color-mix\(in srgb, var\(--color-gold\) 45%, transparent\)/,
    );
    expect(fieldCss).toMatch(/\.input \{[^}]*color: #f7f4ee;/);
    expect(fieldCss).toMatch(/caret-color: var\(--color-gold\);/);
    expect(fieldCss).toMatch(/::placeholder \{[^}]*color: #9a958a;/);
    expect(fieldCss).toMatch(
      /\.search:focus-within \{[^}]*border-bottom-color: var\(--color-gold\);[^}]*box-shadow:/,
    );
    const headerCss = readFileSync("src/shared/BuyerHeader.module.css", "utf8");
    expect(headerCss).toMatch(
      /"cats logo menu"\s+"search search search"\s+"nav nav nav"/,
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

  it("calls back once, 250 ms after the last key, with the last value", () => {
    vi.useFakeTimers();
    const settle = vi.fn();
    const debouncer = createDebouncer<string>(250, settle);
    debouncer.push("с");
    vi.advanceTimersByTime(100);
    debouncer.push("су");
    vi.advanceTimersByTime(100);
    debouncer.push("сук");
    vi.advanceTimersByTime(249);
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
    const query = apiQuery(params, 2, 36);
    expect(query.get("q")).toBe("сукня");
    expect(query.getAll("category")).toEqual(["dresses"]);
    expect(query.getAll("brand")).toEqual(["gepur"]);
    expect(query.getAll("size")).toEqual(["S"]);
    expect(query.getAll("color")).toEqual(["бежевий"]);
    expect(query.get("minPrice")).toBe("100");
    expect(query.get("sort")).toBe("price_asc");
    expect(query.get("page")).toBe("2");
    expect(query.get("pageSize")).toBe("36");
    expect(query.has("cursor")).toBe(false);
    expect(query.get("product")).toBeNull();
  });

  it("sort is kept in the URL; «Спочатку дешевші» is the default", () => {
    let params = new URLSearchParams("q=сукня");
    expect(sortOf(params)).toBe("price_asc");
    params = withSort(params, "newest");
    expect(params.get("sort")).toBe("newest");
    expect(withSort(params, "price_asc").has("sort")).toBe(false);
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

function renderSearch(url: string, response?: SearchPageResponse) {
  const client = new QueryClient();
  if (response !== undefined) {
    const params = new URL(`http://x${url}`).searchParams;
    params.delete("product");
    client.setQueryData(
      ["search", apiQuery(params, pageInUrl(params), PAGE_SIZE).toString()],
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

  it("nothing found: the query, what to try and popular categories", () => {
    const html = renderSearch("/search?q=zzzz", {
      items: [],
      page: 1,
      pageSize: 36,
      totalItems: 0,
      totalPages: 0,
      facets,
    });
    expect(html).toContain(t.emptyTitle("zzzz").replace(/«|»/g, (m) => m));
    for (const hint of t.emptyHints) expect(html).toContain(hint);
    expect(html).toContain(t.popularCategories);
    expect(
      renderToString(
        <MemoryRouter>
          <QueryClientProvider client={new QueryClient()}>
            <EmptyResults query="x" />
          </QueryClientProvider>
        </MemoryRouter>,
      ),
    ).toContain(t.emptyTitle("x"));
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
