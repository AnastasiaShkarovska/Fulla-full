import { renderToString } from "react-dom/server";
import { MemoryRouter } from "react-router";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { describe, expect, it, vi } from "vitest";
import type { ReactNode } from "react";
import type { FeedCard } from "../../api/types";
import { CatalogPage, catalogTitle } from "../../features/catalog/CatalogPage";
import { feedQueryKey } from "../feedQuery";
import { categoryMenuTexts } from "../messages.uk";
import {
  RESULTS_SCROLL_STATE,
  scrollToResults,
  wantsResultsScroll,
} from "../resultsScroll";
import { CategoryList, CategoryMenuView } from "./CategoryMenu";

// A choice in the «Категорії» menu: the catalogue scrolls to its results, the heading over the
// grid says what was chosen and takes the focus (shared/resultsScroll.ts).

// The menu's links show the navigation state they carry (no DOM in these tests).
vi.mock("react-router", async (importOriginal) => {
  const actual = await importOriginal<typeof import("react-router")>();
  return {
    ...actual,
    Link: ({
      to,
      state,
      children,
    }: {
      to: string;
      state?: unknown;
      children: ReactNode;
    }) => (
      <a href={to} data-state={JSON.stringify(state ?? null)}>
        {children}
      </a>
    ),
  };
});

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

const scrollState = JSON.stringify(RESULTS_SCROLL_STATE).replaceAll(
  '"',
  "&quot;",
);

describe("the menu's links ask for the scroll to the results", () => {
  it("«Новинки», «Всі товари» and every category carry the state, on every page", () => {
    const html = renderToString(
      <MemoryRouter>
        <CategoryMenuView
          open
          categoryList={<CategoryList categories={["dresses", "skirts"]} />}
        />
      </MemoryRouter>,
    );
    const links = [...html.matchAll(/<a [^>]*>/g)].map((m) => m[0]);
    expect(links).toHaveLength(4);
    for (const link of links)
      expect(link).toContain(`data-state="${scrollState}"`);
    expect(html).toContain(`>${categoryMenuTexts.newest}<`);
  });

  it("only that state asks for it", () => {
    expect(wantsResultsScroll(RESULTS_SCROLL_STATE)).toBe(true);
    expect(wantsResultsScroll(null)).toBe(false);
    expect(wantsResultsScroll({ productModal: true })).toBe(false);
    expect(wantsResultsScroll({ scrollToResults: "yes" })).toBe(false);
  });
});

describe("the scroll to the results", () => {
  function target() {
    return { scrollIntoView: vi.fn(), focus: vi.fn() };
  }

  it("scrolls the heading smoothly to the top and focuses it without a second scroll", () => {
    const heading = target();
    scrollToResults(heading, false);
    expect(heading.scrollIntoView).toHaveBeenCalledWith({
      block: "start",
      behavior: "smooth",
    });
    expect(heading.focus).toHaveBeenCalledWith({ preventScroll: true });
  });

  it("prefers-reduced-motion: no animation", () => {
    const heading = target();
    scrollToResults(heading, true);
    expect(heading.scrollIntoView).toHaveBeenCalledWith({
      block: "start",
      behavior: "auto",
    });
  });
});

describe("the heading over the grid says what was chosen", () => {
  function page(url: string, pathname = "/") {
    const client = new QueryClient();
    client.setQueryData(feedQueryKey, {
      items: [card("d1", "dresses"), card("s1", "skirts")],
    });
    return renderToString(
      <QueryClientProvider client={client}>
        <MemoryRouter
          initialEntries={[
            { pathname, search: url, state: RESULTS_SCROLL_STATE },
          ]}
        >
          <CatalogPage
            view={pathname === "/categories" ? "categories" : "home"}
          />
        </MemoryRouter>
      </QueryClientProvider>,
    );
  }

  it("«Новинки» (?sort=newest) with the count, focusable by script", () => {
    const html = page("?sort=newest");
    expect(html).toMatch(/<h2[^>]*tabindex="-1"[^>]*>Новинки/);
    expect(html).toMatch(/Новинки.*2 товари/);
  });

  it("«Категорії»: a category's name; «Усі товари» without one", () => {
    expect(page("?category=dresses", "/categories")).toMatch(/<h2[^>]*>Сукні/);
    expect(page("", "/categories")).toMatch(/<h2[^>]*>Усі товари/);
  });

  it("the home page never: always «Усі товари»", () => {
    expect(page("?category=dresses")).toMatch(/<h2[^>]*>Усі товари/);
  });

  it("a chosen category wins over «Новинки»", () => {
    expect(catalogTitle("dresses", "newest")).toBe("Сукні");
    expect(catalogTitle(null, "newest")).toBe("Новинки");
    expect(catalogTitle(null, "price_asc")).toBe("Усі товари");
  });
});
