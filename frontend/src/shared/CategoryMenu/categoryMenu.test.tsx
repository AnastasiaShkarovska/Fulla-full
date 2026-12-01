import { renderToString } from "react-dom/server";
import { MemoryRouter } from "react-router";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { describe, expect, it, vi } from "vitest";
import type { ReactNode } from "react";
import { readFileSync } from "node:fs";
import type { FeedCard } from "../../api/types";
import { CatalogPage } from "../../features/catalog/CatalogPage";
import { feedQueryKey } from "../feedQuery";
import { categoriesWithProducts } from "../categories";
import { categoryMenuTexts as t } from "../messages.uk";
import {
  CategoryList,
  CategoryMenuView,
  NEWEST_HREF,
  categoryHref,
} from "./CategoryMenu";

// «Одяг» in the buyer header: the categories of the catalogue, each a shareable URL.

vi.mock("../reveal", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../reveal")>()),
  useReveal: () => () => undefined,
}));

const card = (id: string, category?: FeedCard["category"]): FeedCard => ({
  id,
  name: `Річ ${id}`,
  brandName: "Бренд",
  priceUah: 1000,
  photoUrl: "https://img.example/x.jpg",
  productUrl: "https://brand.example/x",
  brandStoreCities: [],
  ...(category === undefined ? {} : { category }),
});

const view = (open: boolean, categoryList: ReactNode = null) =>
  renderToString(
    <MemoryRouter>
      <CategoryMenuView open={open} categoryList={categoryList} />
    </MemoryRouter>,
  );

describe("the «Одяг» button", () => {
  it("is a disclosure: aria-expanded / aria-controls, the word «Одяг» is its name", () => {
    const closed = view(false);
    expect(closed).toMatch(
      /<button[^>]*aria-expanded="false"[^>]*aria-controls="[^"]+"/,
    );
    expect(closed).toContain(">Одяг<");
    // Closed: no panel and no request for the feed (nothing to render it from).
    expect(closed).not.toContain("<nav");
    const open = view(true);
    expect(open).toMatch(
      /<button[^>]*aria-expanded="true"[^>]*aria-controls="([^"]+)"/,
    );
    const controls = /aria-controls="([^"]+)"/.exec(open)?.[1];
    expect(open).toContain(`<nav id="${controls}"`);
  });

  it("the panel: «ОДЯГ», «Новинки» (the newest first) and «Всі товари», then the categories", () => {
    const html = view(
      true,
      <CategoryList categories={["dresses", "knitwear", "trousers"]} />,
    );
    expect(html).toMatch(/<h2[^>]*>Одяг<\/h2>/);
    expect(html).toContain(`href="${NEWEST_HREF}"`);
    expect(NEWEST_HREF).toBe("/?sort=newest");
    expect(html).toMatch(/href="\/"[^>]*>Всі товари</);
    expect(html).toContain(`href="/?category=dresses"`);
    expect(html).toContain(">Сукні<");
    expect(html).toContain(">Светри, худі й світшоти<");
    expect(html.indexOf(t.newest)).toBeLessThan(html.indexOf("Сукні"));
  });

  it("while the feed loads: a status line instead of the list", () => {
    expect(view(true, <CategoryList categories={null} />)).toContain(t.loading);
    expect(view(true, <CategoryList categories={null} failed />)).toContain(
      t.error,
    );
  });
});

describe("only categories with products, in the fixed order", () => {
  it("from the feed's cards; a card without one counts as «Інше»", () => {
    expect(
      categoriesWithProducts([
        card("1", "skirts"),
        card("2", "dresses"),
        card("3", "skirts"),
        card("4"),
      ]),
    ).toEqual(["dresses", "skirts", "other"]);
    expect(categoryHref("outerwear")).toBe("/?category=outerwear");
  });
});

describe("a category from the menu in the catalogue", () => {
  function page(url: string) {
    const client = new QueryClient();
    client.setQueryData(feedQueryKey, {
      items: [card("d1", "dresses"), card("s1", "skirts")],
    });
    return renderToString(
      <QueryClientProvider client={client}>
        <MemoryRouter initialEntries={[url]}>
          <CatalogPage />
        </MemoryRouter>
      </QueryClientProvider>,
    );
  }

  it("?category=dresses: «Сукні» over the grid with «×» to clear it, only dresses", () => {
    const html = page("/?category=dresses");
    expect(html).toMatch(/<h2[^>]*>Сукні/);
    expect(html).toContain('aria-label="Скинути категорію: Сукні"');
    expect(html).toContain('data-open-product="d1"');
    expect(html).not.toContain('data-open-product="s1"');
  });

  it("without a category: «Усі товари», no «×»", () => {
    const html = page("/");
    expect(html).toMatch(/<h2[^>]*>Усі товари/);
    expect(html).not.toContain("Скинути категорію");
  });
});

describe("the panel's size and look (CSS)", () => {
  const read = (path: string) =>
    readFileSync(
      decodeURIComponent(new URL(path, import.meta.url).pathname),
      "utf8",
    );
  const css = read("./CategoryMenu.module.css");
  const tokens = read("../tokens.css");

  it("from 768px: under «Одяг» from the left, as wide as its content, ≤ 900px and inside the window", () => {
    const tablet = css.slice(css.indexOf("@media (min-width: 768px)"));
    const panel = /\.panel \{([^}]*)\}/.exec(tablet)?.[1] ?? "";
    expect(panel).toMatch(/left: max\(\s*var\(--header-gutter/);
    expect(panel).toMatch(/right: auto;/);
    expect(panel).toMatch(/width: max-content;/);
    expect(panel).toMatch(
      /max-width: min\(\s*var\(--category-menu-max-width\),\s*calc\(100% - 2 \* var\(--header-gutter/,
    );
    expect(tokens).toMatch(/--category-menu-max-width: 900px;/);
  });

  it("columns 48px apart, rows 36px with a mouse", () => {
    expect(tokens).toMatch(/--category-menu-column-gap: 48px;/);
    expect(tokens).toMatch(/--category-menu-row-height: 36px;/);
  });

  it("the cabinet's cream background, a warm frame and a shadow", () => {
    expect(css).toMatch(/background-color: var\(--color-cream\);/);
    const tablet = css.slice(css.indexOf("@media (min-width: 768px)"));
    expect(tablet).toMatch(
      /border: var\(--border-width\) solid var\(--color-cream-border\);/,
    );
    expect(tablet).toMatch(/box-shadow: var\(--shadow-lg\);/);
  });
});
