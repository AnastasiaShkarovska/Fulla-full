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

// «Категорія одягу» in the buyer header: the categories of the catalogue, each a shareable URL.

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

describe("the «Категорії» button", () => {
  it("is a disclosure: aria-expanded / aria-controls, «Категорії» is its name", () => {
    const closed = view(false);
    expect(closed).toMatch(
      /<button[^>]*aria-expanded="false"[^>]*aria-controls="[^"]+"[^>]*aria-label="Категорії"/,
    );
    expect(closed).toContain(">Категорії<");
    expect(closed).not.toContain(">Одяг<");
    // Closed: no panel and no request for the feed (nothing to render it from).
    expect(closed).not.toContain("<nav");
    const open = view(true);
    expect(open).toMatch(
      /<button[^>]*aria-expanded="true"[^>]*aria-controls="([^"]+)"/,
    );
    const controls = /aria-controls="([^"]+)"/.exec(open)?.[1];
    expect(open).toContain(`<nav id="${controls}"`);
  });

  it("the panel: «Категорія одягу», «Новинки» (the newest first) and «Всі товари», then the categories", () => {
    const html = view(
      true,
      <CategoryList categories={["dresses", "knitwear", "trousers"]} />,
    );
    expect(html).toMatch(/<h2[^>]*>Категорія одягу<\/h2>/);
    expect(html).toContain('aria-label="Закрити меню «Категорія одягу»"');
    expect(html).toContain(`href="${NEWEST_HREF}"`);
    expect(NEWEST_HREF).toBe("/?sort=newest");
    expect(html).toMatch(/href="\/"[^>]*>Всі товари</);
    expect(html).toContain(`href="/categories?category=dresses"`);
    // No «Усі категорії»: «Всі товари» already shows every product.
    expect(html).not.toContain("Усі категорії");
    expect(html).not.toMatch(/href="\/categories"/);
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
    expect(categoryHref("outerwear")).toBe("/categories?category=outerwear");
    expect(categoryHref("outerwear", "men")).toBe(
      "/categories?gender=men&category=outerwear",
    );
  });
});

describe("a category from the menu in «Категорії» (/categories)", () => {
  function page(url: string) {
    const client = new QueryClient();
    client.setQueryData(feedQueryKey, {
      items: [card("d1", "dresses"), card("s1", "skirts")],
    });
    return renderToString(
      <QueryClientProvider client={client}>
        <MemoryRouter initialEntries={[url]}>
          <CatalogPage view="categories" />
        </MemoryRouter>
      </QueryClientProvider>,
    );
  }

  it("?category=dresses: «Сукні» over the grid with «×» to clear it, only dresses", () => {
    const html = page("/categories?category=dresses");
    expect(html).toMatch(/<h2[^>]*>Сукні/);
    expect(html).toContain('aria-label="Скинути категорію: Сукні"');
    expect(html).toContain('data-open-product="d1"');
    expect(html).not.toContain('data-open-product="s1"');
  });

  it("without a category: «Усі товари», no «×»", () => {
    const html = page("/categories");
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

  const tablet = css.slice(css.indexOf("@media (min-width: 768px)"));
  const rule = (source: string, selector: string) =>
    new RegExp(`\\${selector} \\{([^}]*)\\}`).exec(source)?.[1] ?? "";

  it("from 768px: the background across the whole window, right under the header", () => {
    const panel = rule(tablet, ".panel");
    expect(panel).toMatch(/top: 100%;/);
    expect(panel).toMatch(/right: 0;/);
    expect(panel).toMatch(/left: 0;/);
    expect(panel).not.toMatch(/max-content|max-width/);
    expect(tokens).not.toMatch(/--category-menu-max-width/);
  });

  it("the links inside the page's container: --container-wide (xwide from 1440px) + the gutter", () => {
    const inner = rule(tablet, ".inner");
    expect(inner).toMatch(
      /max-width: calc\(var\(--container-wide\) \+ 2 \* var\(--layout-gutter\)\);/,
    );
    expect(inner).toMatch(/padding: var\(--space-2\) var\(--layout-gutter\);/);
    const wide = css.slice(css.indexOf("@media (min-width: 1440px)"));
    expect(rule(wide, ".inner")).toMatch(
      /max-width: calc\(var\(--container-xwide\) \+ 2 \* var\(--layout-gutter\)\);/,
    );
  });

  it("the categories are bordered buttons that wrap; the current one dark green", () => {
    const list = /\.categoryList \{[^}]*display: flex;[^}]*\}/.exec(css)?.[0];
    expect(list).toMatch(/flex-wrap: wrap;/);
    expect(css).not.toMatch(/--menu-rows|grid-template-rows/);
    const pill = rule(css, ".menu .pill");
    expect(pill).toMatch(/border: 1px solid var\(--color-gray-border\);/);
    expect(pill).toMatch(/border-radius: var\(--radius-md\);/);
    expect(pill).toMatch(/background: var\(--color-white\);/);
    expect(rule(css, ".menu .pill:hover")).toMatch(
      /border-color: var\(--color-green\);/,
    );
    const current =
      /\.menu \.pill\[aria-current="page"\] \{([^}]*)\}/.exec(css)?.[1] ?? "";
    expect(current).toMatch(/background: var\(--color-green\);/);
    expect(current).toMatch(/color: var\(--color-white\);/);
  });

  it("the category /categories shows now is marked (aria-current), the others are not", () => {
    const html = renderToString(
      <MemoryRouter>
        <CategoryList
          categories={["dresses", "skirts", "tops"]}
          section="women"
          current="tops"
        />
      </MemoryRouter>,
    );
    expect([...html.matchAll(/aria-current="page"/g)]).toHaveLength(1);
    expect(html).toMatch(/<a[^>]*data-category="tops"[^>]*aria-current="page"/);
    expect(html).toContain('href="/categories?gender=women&amp;category=tops"');
    expect(
      renderToString(
        <MemoryRouter>
          <CategoryList categories={["dresses"]} />
        </MemoryRouter>,
      ),
    ).not.toContain("aria-current");
  });

  it("the quick links stay a column on the left with a thin line", () => {
    expect(rule(tablet, ".quick")).toMatch(
      /border-right: var\(--border-width\) solid var\(--color-cream-border\);/,
    );
  });

  it("the button: gold text, no frame, a thin half-transparent gold underline; hover / open: the underline fully gold, the text lighter", () => {
    const button = rule(css, ".menu .trigger");
    expect(button).toMatch(/color: var\(--color-gold\);/);
    expect(button).toMatch(/border: none;/);
    expect(button).toMatch(/background-color: transparent;/);
    expect(rule(css, ".menu .trigger::after")).toMatch(
      /background-color: color-mix\(in srgb, var\(--color-gold\) 45%, transparent\);/,
    );
    const states =
      /\.menu \.trigger\[aria-expanded="true"\] \{([^}]*)\}/.exec(css)?.[1] ??
      "";
    expect(css).toMatch(
      /\.menu \.trigger:hover:not\(:disabled\),\s*\.menu \.trigger\[aria-expanded="true"\] \{/,
    );
    expect(states).toMatch(
      /color: color-mix\(in srgb, var\(--color-gold\) 80%, var\(--color-white\)\);/,
    );
    expect(
      /\.menu \.trigger\[aria-expanded="true"\]::after \{([^}]*)\}/.exec(
        css,
      )?.[1],
    ).toMatch(/background-color: var\(--color-gold\);/);
    // ⌄ turns up while the menu is open.
    expect(css).toMatch(
      /\.menu \.trigger\[aria-expanded="true"\] \.chevron \{[^}]*transform: rotate\(180deg\);/,
    );
    expect(rule(css, ".menu .trigger:focus-visible")).toMatch(
      /outline: var\(--focus-ring-width\) solid var\(--color-gold\);/,
    );
    expect(css).not.toMatch(/--color-header-hover|--color-on-header/);
  });

  it("the heading is for screen readers only from 768px (the button already says it)", () => {
    expect(rule(tablet, ".head")).toMatch(/clip-path: inset\(50%\);/);
  });

  it("the quick links 48px from the categories, rows 36px with a mouse", () => {
    expect(tokens).toMatch(/--category-menu-column-gap: 48px;/);
    expect(tokens).toMatch(/--category-menu-row-height: 36px;/);
  });

  it("the cabinet's cream background, a warm line at the bottom and a shadow", () => {
    expect(css).toMatch(/background-color: var\(--color-cream\);/);
    expect(rule(tablet, ".panel")).toMatch(
      /border-bottom: var\(--border-width\) solid var\(--color-cream-border\);/,
    );
    expect(tablet).toMatch(/box-shadow: var\(--shadow-lg\);/);
  });
});
