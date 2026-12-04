/**
 * Numbered pages under every product grid: 36 cards a page, ?page= in the URL, «НАСТУПНА
 * СТОРІНКА →» except on the last page, «← 1 2 3 … 40 →», «Показано 37–72 з 1489 товарів»;
 * a filter change goes back to page 1.
 */
import { describe, expect, it, vi } from "vitest";
import { readFileSync } from "node:fs";
import { renderToString } from "react-dom/server";
import { MemoryRouter } from "react-router";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { FeedCard } from "../../api/types";
import { feedQueryKey } from "../../features/feed/FeedPage";
import { CatalogPage } from "../../features/catalog/CatalogPage";
import { paginationTexts as t } from "../messages.uk";
import {
  clampPage,
  pageInUrl,
  pageItems,
  pageSlice,
  PAGE_SIZE,
  shownRange,
  totalPagesOf,
  withoutPage,
  withPage,
} from "../pagination";
import { PaginationView } from "./Pagination";
import type { SavedProduct } from "../productLists";
import { initialSavedProductsState } from "../SavedProducts/savedProductsState";
import { SavedProductsView } from "../SavedProducts/SavedProducts";

vi.mock("../reveal", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../reveal")>()),
  useReveal: () => () => undefined,
}));

const view = (page: number, totalItems: number, query = "") =>
  renderToString(
    <MemoryRouter>
      <PaginationView
        page={page}
        totalPages={totalPagesOf(totalItems)}
        totalItems={totalItems}
        search={new URLSearchParams(query)}
      />
    </MemoryRouter>,
  );

describe("the page helpers", () => {
  it("36 a page; the pages count every card", () => {
    expect(PAGE_SIZE).toBe(36);
    expect(totalPagesOf(0)).toBe(0);
    expect(totalPagesOf(36)).toBe(1);
    expect(totalPagesOf(37)).toBe(2);
    expect(totalPagesOf(1489)).toBe(42);
  });

  it("?page= is a whole number from 1; anything else is page 1", () => {
    expect(pageInUrl(new URLSearchParams())).toBe(1);
    expect(pageInUrl(new URLSearchParams("page=2"))).toBe(2);
    for (const bad of ["0", "-1", "abc", "2.5", ""]) {
      expect(pageInUrl(new URLSearchParams({ page: bad }))).toBe(1);
    }
    expect(clampPage(99, 3)).toBe(3);
    expect(clampPage(1, 0)).toBe(1);
  });

  it("page 1 has no ?page=; the other parameters stay", () => {
    const params = new URLSearchParams("brand=gepur&page=3");
    expect(withPage(params, 2).toString()).toBe("brand=gepur&page=2");
    expect(withoutPage(params).toString()).toBe("brand=gepur");
  });

  it("?page=2 is cards 37–72", () => {
    const items = Array.from({ length: 100 }, (_, i) => i + 1);
    expect(pageSlice(items, 1)).toEqual(items.slice(0, 36));
    expect(pageSlice(items, 2)[0]).toBe(37);
    expect(pageSlice(items, 2).at(-1)).toBe(72);
    expect(pageSlice(items, 3)).toHaveLength(28);
    expect(shownRange(2, 1489)).toEqual({ from: 37, to: 72 });
    expect(shownRange(3, 100)).toEqual({ from: 73, to: 100 });
  });

  it("first, last, the current one ±1, «…» for the rest", () => {
    expect(pageItems(1, 40)).toEqual([1, 2, "gap", 40]);
    expect(pageItems(20, 40)).toEqual([1, "gap", 19, 20, 21, "gap", 40]);
    expect(pageItems(40, 40)).toEqual([1, "gap", 39, 40]);
    // A single left-out page is shown itself.
    expect(pageItems(3, 40)).toEqual([1, 2, 3, 4, "gap", 40]);
    expect(pageItems(2, 3)).toEqual([1, 2, 3]);
  });
});

describe("PaginationView", () => {
  it("nothing for a list that fits on one page", () => {
    expect(view(1, 36)).toBe("");
    expect(view(1, 0)).toBe("");
  });

  it("page 1: «Наступна сторінка» to ?page=2, «←» inactive, 1 is the current page", () => {
    const html = view(1, 1489, "category=tshirts");
    expect(html).toContain("data-next-page");
    expect(html).toContain(t.next);
    expect(html).toContain('href="/?category=tshirts&amp;page=2"');
    expect(html).toMatch(
      /<span[^>]*aria-disabled="true"[^>]*data-arrow="previous"/,
    );
    expect(html).toMatch(/aria-current="page"[^>]*>1</);
    expect(html).toContain(t.shown(1, 36, 1489));
    expect(html).toContain(">42<");
  });

  it("page 2: «Показано 37–72 з 1489 товарів»; page 1's link has no ?page=", () => {
    const html = view(2, 1489);
    expect(t.shown(37, 72, 1489)).toBe("Показано 37–72 з 1489 товарів");
    expect(html).toContain(t.shown(37, 72, 1489));
    expect(html).toMatch(/aria-current="page"[^>]*>2</);
    expect(html).toMatch(/<a[^>]*data-arrow="previous"/);
    expect(html).toContain(`aria-label="${t.pageLabel(1)}"`);
  });

  it("the last page has no «Наступна сторінка» and an inactive «→»", () => {
    const html = view(42, 1489);
    expect(html).not.toContain("data-next-page");
    expect(html).not.toContain(`>${t.next}<`);
    expect(html).toMatch(
      /<span[^>]*aria-disabled="true"[^>]*data-arrow="next"/,
    );
    expect(html).toContain(t.shown(1477, 1489, 1489));
  });

  it("a phone: the button across the width, «← 2 / 40 →» instead of the numbers", () => {
    const css = readFileSync(
      new URL("./Pagination.module.css", import.meta.url),
      "utf8",
    );
    const phone = css.slice(css.indexOf("@media (max-width: 600px)"));
    expect(phone).toMatch(/\.next\s*\{[^}]*width:\s*100%/);
    expect(phone).toMatch(/\.pages\s*\{[^}]*display:\s*none/);
    expect(phone).toMatch(/\.compact\s*\{[^}]*display:\s*inline/);
    expect(view(2, 1440)).toMatch(/2<!-- --> \/ <!-- -->40/);
    // The current page is underlined in green.
    expect(css).toMatch(
      /\.page\[aria-current="page"\]\s*\{[^}]*border-bottom-color:\s*var\(--color-green\)/,
    );
  });
});

describe("the catalogue in pages", () => {
  const BRAND = "Сторінкова";
  const items: FeedCard[] = Array.from({ length: 100 }, (_, i) => ({
    id: `c${i + 1}`,
    name: `Товар №${i + 1}.`,
    brandName: BRAND,
    priceUah: 1000,
    photoUrl: "https://img.example/x.jpg",
    productUrl: "https://brand.example/x",
  }));
  const render = (url: string) => {
    const client = new QueryClient();
    client.setQueryData(feedQueryKey, { items });
    return renderToString(
      <QueryClientProvider client={client}>
        <MemoryRouter initialEntries={[url]}>
          <CatalogPage />
        </MemoryRouter>
      </QueryClientProvider>,
    );
  };
  const shownIds = (html: string) =>
    [...html.matchAll(/Товар №(\d+)\./g)].map((m) => Number(m[1]));
  const unique = (ids: number[]) => [...new Set(ids)];
  // The brand page keeps the server's order, so the pages are predictable.
  const brandPage = `/?brand=${encodeURIComponent(BRAND.toLowerCase())}`;

  it("«Усі товари»: 36 tiles, the count is every card", () => {
    const html = render("/");
    expect(unique(shownIds(html))).toHaveLength(36);
    expect(html).toContain(t.shown(1, 36, 100));
    expect(html).not.toContain("Показати ще");
  });

  it("?page=2 shows the next 36 cards", () => {
    expect(unique(shownIds(render(brandPage)))).toEqual(
      Array.from({ length: 36 }, (_, i) => i + 1),
    );
    const second = render(`${brandPage}&page=2`);
    expect(unique(shownIds(second))).toEqual(
      Array.from({ length: 36 }, (_, i) => i + 37),
    );
    expect(second).toContain(t.shown(37, 72, 100));
  });

  it("the last page has no «Наступна сторінка»", () => {
    const html = render(`${brandPage}&page=3`);
    expect(unique(shownIds(html))).toHaveLength(28);
    expect(html).not.toContain("data-next-page");
    // Past the last page: the last page.
    expect(unique(shownIds(render(`${brandPage}&page=9`)))).toHaveLength(28);
  });

  it("a filter, category, colour or sort change goes back to page 1", () => {
    const hook = readFileSync(
      new URL("../../features/catalog/useCatalogFilters.ts", import.meta.url),
      "utf8",
    );
    expect(hook).toMatch(/setSearchParams\(withoutPage\(next\)\)/);
    const catalog = readFileSync(
      new URL("../../features/catalog/CatalogPage.tsx", import.meta.url),
      "utf8",
    );
    expect(catalog).toMatch(/withoutPage\(withChosenSort\(current, next\)\)/);
    const search = readFileSync(
      new URL("../../features/search/SearchPage.tsx", import.meta.url),
      "utf8",
    );
    expect(search).toMatch(/withoutPage\(withChosenSort\(params, next\)\)/);
  });
});

describe("«Вподобане» in pages: only with more than 36 products", () => {
  const saved = (count: number): SavedProduct[] =>
    Array.from({ length: count }, (_, i) => ({
      id: `f${i + 1}`,
      name: `Улюблене №${i + 1}.`,
      brandName: "Бренд",
      priceUah: 1000,
      photoUrl: "https://img.example/x.jpg",
      productUrl: "https://brand.example/x",
    }));
  const page = (items: SavedProduct[], query = "") =>
    renderToString(
      <MemoryRouter>
        <SavedProductsView
          titleId="t"
          title="Вподобане"
          items={items}
          emptyText="Порожньо"
          emptyLinks={[{ to: "/feed", text: "Почати свайпати" }]}
          listLabel="Вподобані товари"
          removeLabel="Прибрати"
          onRemove={() => undefined}
          state={initialSavedProductsState}
          dispatch={() => undefined}
          reduceMotion
          requestFocus={() => undefined}
          search={new URLSearchParams(query)}
        />
      </MemoryRouter>,
    );
  const ids = (html: string) => [
    ...new Set(
      [...html.matchAll(/Улюблене №(\d+)\./g)].map((m) => Number(m[1])),
    ),
  ];

  it("36 products: one grid, no pages", () => {
    const html = page(saved(36));
    expect(ids(html)).toHaveLength(36);
    expect(html).not.toContain(t.label);
  });

  it("40 products: 36 on page 1, the other 4 on ?page=2", () => {
    const first = page(saved(40));
    expect(ids(first)).toHaveLength(36);
    expect(first).toContain("data-next-page");
    const second = page(saved(40), "page=2");
    expect(ids(second)).toEqual([37, 38, 39, 40]);
    expect(second).not.toContain("data-next-page");
    expect(second).toContain(t.shown(37, 40, 40));
  });
});
