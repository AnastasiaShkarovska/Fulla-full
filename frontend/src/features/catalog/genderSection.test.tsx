import { readFileSync } from "node:fs";
import { isValidElement, type ReactElement, type ReactNode } from "react";
import { renderToString } from "react-dom/server";
import { MemoryRouter } from "react-router";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { describe, expect, it, vi } from "vitest";
import type { FeedCard } from "../../api/types";
import { feedQueryKey } from "../feed/FeedPage";
import { CatalogPage } from "./CatalogPage";
import {
  CategoryList,
  categoryHref,
} from "../../shared/CategoryMenu/CategoryMenu";
import { GenderTabs } from "../../shared/GenderTabs/GenderTabs";
import { sectionCategories, type Section } from "../../shared/genders";
import {
  countActiveFilters,
  filterCatalog,
  parseFilters,
  withoutFilters,
} from "./catalog";
import { filterParams, withFiltersApplied } from "./filterState";
import { withoutCategories, withoutCategoryParams } from "./useCatalogFilters";

// The tiles' entrance animation is not under test.
vi.mock("../../shared/reveal", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../../shared/reveal")>()),
  useReveal: () => () => undefined,
}));

function card(
  id: string,
  gender: FeedCard["gender"],
  category: FeedCard["category"],
): FeedCard {
  return {
    id,
    name: `Товар ${id}`,
    brandName: "Goldi",
    priceUah: 1000,
    photoUrl: "https://cdn.goldi.ua/a.jpg",
    productUrl: "https://goldi.ua/a",
    category,
    gender,
  };
}

const CATALOGUE: FeedCard[] = [
  card("dress", "WOMEN", "dresses"),
  card("skirt", "WOMEN", "skirts"),
  card("shirt", "MEN", "shirts"),
  card("hoodie", "UNISEX", "knitwear"),
];

/** Every element of a tree whose props match, walking function components by calling them. */
function findAll(
  node: ReactNode,
  match: (element: ReactElement<Record<string, unknown>>) => boolean,
): ReactElement<Record<string, unknown>>[] {
  const found: ReactElement<Record<string, unknown>>[] = [];
  const visit = (current: ReactNode): void => {
    if (Array.isArray(current)) {
      current.forEach(visit);
      return;
    }
    if (!isValidElement<Record<string, unknown>>(current)) return;
    if (match(current)) found.push(current);
    visit(current.props.children as ReactNode);
  };
  visit(node);
  return found;
}

describe("«ЖІНОЧЕ» / «ЧОЛОВІЧЕ» tabs (the header's «Категорії» menu)", () => {
  it("are two big tabs; the active one is pressed", () => {
    const html = renderToString(
      <GenderTabs section="women" onSelect={() => undefined} />,
    );
    expect(html).toContain('aria-pressed="true" data-section="women">Жіноче');
    expect(html).toContain('aria-pressed="false" data-section="men">Чоловіче');
    expect(html).not.toContain("Оберіть розділ");
  });

  it("have one size everywhere: no smaller variant", () => {
    const css = readFileSync(
      new URL("../../shared/GenderTabs/GenderTabs.module.css", import.meta.url)
        .pathname,
      "utf8",
    );
    expect(css).toMatch(/\.tab \{[^}]*font-size: var\(--font-size-h2\);/);
    expect(css).not.toContain(".compact");
  });

  it("a tab chooses its section; the active tab again shows all cards", () => {
    const onSelect = vi.fn<(section: Section | null) => void>();
    const buttons = findAll(
      GenderTabs({ section: "women", onSelect }),
      (element) => element.type === "button",
    );
    (buttons[1]!.props.onClick as () => void)();
    (buttons[0]!.props.onClick as () => void)();
    expect(onSelect.mock.calls).toEqual([["men"], [null]]);
  });
});

describe("the switch changes the list of categories (the header's «Категорії» panel)", () => {
  function pills(section: Section | null): string[] {
    const html = renderToString(
      <MemoryRouter>
        <CategoryList
          categories={sectionCategories(CATALOGUE, section)}
          section={section}
        />
      </MemoryRouter>,
    );
    return [...html.matchAll(/data-category="([^"]+)"/g)].map(
      (match) => match[1]!,
    );
  }

  it("«Жіноче» shows only the women's categories, «Чоловіче» only the men's (no unisex)", () => {
    expect(pills("women")).toEqual(["dresses", "skirts"]);
    expect(pills("men")).toEqual(["shirts"]);
    expect(pills(null)).toEqual(["shirts", "knitwear", "dresses", "skirts"]);
  });

  it("the header menu lists the section's categories; its links open «Категорії» in that section", () => {
    const html = renderToString(
      <MemoryRouter>
        <CategoryList
          categories={sectionCategories(CATALOGUE, "men")}
          section="men"
        />
      </MemoryRouter>,
    );
    expect(html).toContain('href="/categories?gender=men&amp;category=shirts"');
    expect(html).not.toContain("dresses");
    expect(categoryHref("dresses")).toBe("/categories?category=dresses");
  });
});

/** The page at `url` («/» or «/categories…»), the catalogue loaded (`complete: false` = pages coming). */
function render(
  url: string,
  feed: object = { items: CATALOGUE, complete: true },
) {
  const client = new QueryClient();
  client.setQueryData(feedQueryKey, feed);
  const view = url.startsWith("/categories") ? "categories" : "home";
  return renderToString(
    <QueryClientProvider client={client}>
      <MemoryRouter initialEntries={[url]}>
        <CatalogPage view={view} />
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

const tiles = (html: string) =>
  [...html.matchAll(/data-open-product="([^"]+)"/g)]
    .map((match) => match[1])
    .sort();

const pillsOn = (html: string) =>
  [...html.matchAll(/data-category="([^"]+)"/g)].map((match) => match[1]);

/** «N товарів» next to the heading over the grid (the last count: «Бренди» has one too). */
const countOf = (html: string) =>
  [...html.matchAll(/_count_[^"]*">([^<]+)</g)].at(-1)?.[1] ?? null;

const EVERY_CARD = ["dress", "hoodie", "shirt", "skirt"];

describe("the home page: the banner, «Бренди» and every product", () => {
  it("no «ЖІНОЧЕ» / «ЧОЛОВІЧЕ» tabs and no category buttons", () => {
    const html = render("/");
    expect(html).not.toContain("data-section=");
    expect(html).not.toContain("Розділ каталогу");
    expect(pillsOn(html)).toEqual([]);
    expect(html).toMatch(/<h2[^>]*>Усі товари/);
    expect(tiles(html)).toEqual(EVERY_CARD);
    expect(countOf(html)).toBe("4 товари");
  });

  it("ignores ?gender= and ?category= in the URL: always every product", () => {
    for (const url of [
      "/?gender=men",
      "/?category=dresses",
      "/?gender=women&category=shirts",
    ]) {
      const html = render(url);
      expect(tiles(html)).toEqual(EVERY_CARD);
      expect(html).toMatch(/<h2[^>]*>Усі товари/);
      expect(html).not.toContain("Скинути категорію");
    }
  });

  it("never reads the remembered section, and remembered filters come back without both", () => {
    const source = readFileSync(
      new URL("./CatalogPage.tsx", import.meta.url).pathname,
      "utf8",
    );
    // The section is read only for «Категорії».
    expect(source).not.toContain("useSection");
    expect(source).toContain("categories: isCategories");
    const saved = parseFilters(
      new URLSearchParams("gender=men&category=shirts&maxPrice=2000"),
    );
    const home = withoutCategories(saved);
    expect(home).not.toHaveProperty("gender");
    expect(home.categories).toEqual([]);
    expect(home.maxPrice).toBe(2000);
    expect(
      withoutCategoryParams(
        new URLSearchParams("gender=men&category=shirts&sort=newest"),
      ).toString(),
    ).toBe("sort=newest");
  });
});

describe("«Категорії» (/categories): only the results of a choice in the header panel", () => {
  it("no heading, no «ЖІНОЧЕ» / «ЧОЛОВІЧЕ», no category buttons on the page", () => {
    for (const url of [
      "/categories",
      "/categories?gender=men",
      "/categories?gender=women&category=dresses",
    ]) {
      const html = render(url);
      expect(html).not.toMatch(/<h1[^>]*>Категорії/);
      expect(html).not.toContain("data-section=");
      expect(pillsOn(html)).toEqual([]);
    }
    const all = render("/categories");
    expect(tiles(all)).toEqual(EVERY_CARD);
    expect(countOf(all)).toBe("4 товари");
  });

  it("a section: only its gender's products, never a unisex one", () => {
    const men = render("/categories?gender=men");
    expect(tiles(men)).toEqual(["shirt"]);
    expect(countOf(men)).toBe("1 товар");
    const women = render("/categories?gender=women");
    expect(tiles(women)).toEqual(["dress", "skirt"]);
    expect(countOf(women)).toBe("2 товари");
    // «Усі товари» still has the unisex hoodie.
    expect(tiles(render("/"))).toContain("hoodie");
  });

  it("a category: «СУКНІ × 1 товар» — its name, «×» to reset, the count follows the filter", () => {
    const html = render("/categories?gender=women&category=dresses");
    expect(html).toMatch(
      /<h2[^>]*>Сукні<button[^>]*aria-label="Скинути категорію: Сукні"[\s\S]*?_count_[^"]*">1 товар</,
    );
    expect(tiles(html)).toEqual(["dress"]);
    expect(countOf(html)).toBe("1 товар");
    expect(countOf(render("/categories?category=knitwear"))).toBe("1 товар");
  });

  it("while pages are still coming, a section's count is its own, not the server's total", () => {
    const loading = { items: CATALOGUE, total: 900, complete: false };
    expect(countOf(render("/", loading))).toBe("900 товарів");
    expect(countOf(render("/categories?gender=men", loading))).toBe("1 товар");
    expect(countOf(render("/categories?category=dresses", loading))).toBe(
      "1 товар",
    );
  });
});

describe("?gender= in the feed's filters (/feed only)", () => {
  it("men see only men's cards, women only women's; unisex cards only without a section", () => {
    const ids = (query: string) =>
      filterCatalog(CATALOGUE, parseFilters(new URLSearchParams(query))).map(
        (item) => item.id,
      );
    expect(ids("gender=men")).toEqual(["shirt"]);
    expect(ids("gender=women")).toEqual(["dress", "skirt"]);
    expect(ids("")).toEqual(["dress", "skirt", "shirt", "hoodie"]);
    expect(ids("gender=men&category=knitwear")).toEqual([]);
    expect(ids("category=knitwear")).toEqual(["hoodie"]);
    // An unknown value is no section.
    expect(ids("gender=kids")).toHaveLength(4);
  });

  it("is a section, not a filter: no badge count, kept by «Скинути все», in the URL", () => {
    const params = new URLSearchParams("gender=women&maxPrice=2000");
    const filters = parseFilters(params);
    expect(filters.gender).toBe("women");
    expect(countActiveFilters(filters)).toBe(1);
    expect(withoutFilters(params).toString()).toBe("gender=women");
    expect(filterParams(filters).toString()).toBe("gender=women&maxPrice=2000");
    expect(
      withFiltersApplied(
        new URLSearchParams("gender=men&sort=newest"),
        filters,
      ).toString(),
    ).toBe("sort=newest&gender=women&maxPrice=2000");
    // Filters parsed without a section compare equal to the older shape.
    expect(parseFilters(new URLSearchParams(""))).not.toHaveProperty("gender");
  });
});
