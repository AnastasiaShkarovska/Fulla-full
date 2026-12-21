import { renderToString } from "react-dom/server";
import { MemoryRouter } from "react-router";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { ReactNode } from "react";
import type { FeedCard } from "../../api/types";
import { CatalogPage, catalogTitle } from "../../features/catalog/CatalogPage";
import { feedQueryKey } from "../feedQuery";
import {
  RESULTS_SCROLL_STATE,
  RESULTS_SCROLL_WAIT_MS,
  resultsScrollTop,
  scrollToResultsWhenReady,
  wantsResultsScroll,
} from "../resultsScroll";
import { CatalogMenuView } from "./CatalogMenu";

// A choice in the «Каталог» menu: the catalogue scrolls to its results, the heading over the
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
  it("every link of the open «Каталог» carries the state", () => {
    const html = renderToString(
      <MemoryRouter>
        <CatalogMenuView
          open
          desktop
          section="women"
          data={{
            categories: {
              women: ["dresses", "outerwear", "tops", "trousers"],
              men: [],
            },
          }}
        />
      </MemoryRouter>,
    );
    const links = [...html.matchAll(/<a [^>]*>/g)].map((m) => m[0]);
    expect(links.length).toBeGreaterThan(10);
    for (const link of links)
      expect(link).toContain(`data-state="${scrollState}"`);
  });

  it("only that state asks for it", () => {
    expect(wantsResultsScroll(RESULTS_SCROLL_STATE)).toBe(true);
    expect(wantsResultsScroll(null)).toBe(false);
    expect(wantsResultsScroll({ productModal: true })).toBe(false);
    expect(wantsResultsScroll({ scrollToResults: "yes" })).toBe(false);
  });
});

describe("the scroll to the results", () => {
  it("puts the heading under the bar: its place minus the bar and its own margin", () => {
    expect(
      resultsScrollTop({
        elementTop: 900,
        scrollPaddingTop: 48,
        scrollMarginTop: 24,
      }),
    ).toBe(828);
    expect(
      resultsScrollTop({
        elementTop: 50,
        scrollPaddingTop: 48,
        scrollMarginTop: 24,
      }),
    ).toBe(0);
  });

  /**
   * A page `height` tall with the heading at `top.value` (by layout, not by its painted box).
   */
  function page(height: { value: number }, top = { value: 900 }) {
    const scrollTo = vi.fn();
    let onResize: (() => void) | null = null;
    const disconnect = vi.fn();
    const listeners = new Map<string, () => void>();
    vi.stubGlobal("window", {
      innerHeight: 800,
      scrollTo,
      addEventListener: (type: string, listener: () => void) =>
        listeners.set(type, listener),
      removeEventListener: (type: string) => listeners.delete(type),
    });
    vi.stubGlobal("document", {
      documentElement: {
        get scrollHeight() {
          return height.value;
        },
      },
      body: {},
    });
    vi.stubGlobal("getComputedStyle", (element: unknown) =>
      element === heading
        ? { scrollMarginTop: "24px" }
        : { scrollPaddingTop: "48px" },
    );
    vi.stubGlobal(
      "ResizeObserver",
      class {
        constructor(callback: () => void) {
          onResize = callback;
        }
        observe() {}
        // Like the real one: no notification after disconnect().
        disconnect() {
          onResize = null;
          disconnect();
        }
      },
    );
    const heading = {
      get offsetTop() {
        return top.value;
      },
      offsetParent: null,
      focus: vi.fn(),
    } as unknown as HTMLElement;
    return {
      heading,
      scrollTo,
      disconnect,
      listeners,
      resize: () => onResize?.(),
    };
  }

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.useRealTimers();
  });

  it("a page tall enough: scrolls smoothly at once and focuses without a second scroll", () => {
    const { heading, scrollTo } = page({ value: 3000 });
    scrollToResultsWhenReady(heading, false);
    expect(scrollTo).toHaveBeenCalledOnce();
    expect(scrollTo).toHaveBeenCalledWith({ top: 828, behavior: "smooth" });
    expect(heading.focus).toHaveBeenCalledWith({ preventScroll: true });
  });

  it("prefers-reduced-motion: no animation", () => {
    const { heading, scrollTo } = page({ value: 3000 });
    scrollToResultsWhenReady(heading, true);
    expect(scrollTo).toHaveBeenCalledWith({ top: 828, behavior: "auto" });
  });

  it("a page still too short (left scrolled, like the cart): waits for it, then scrolls once", () => {
    const height = { value: 1200 };
    const { heading, scrollTo, resize } = page(height);
    scrollToResultsWhenReady(heading, false);
    expect(scrollTo).not.toHaveBeenCalled();
    resize();
    expect(scrollTo).not.toHaveBeenCalled();
    height.value = 3000;
    resize();
    resize();
    expect(scrollTo).toHaveBeenCalledOnce();
    expect(scrollTo).toHaveBeenCalledWith({ top: 828, behavior: "smooth" });
  });

  it("the blocks above grow while it scrolls: the same scroll goes on to the new place", () => {
    const top = { value: 900 };
    const { heading, scrollTo, resize } = page({ value: 3000 }, top);
    scrollToResultsWhenReady(heading, false);
    top.value = 980;
    resize();
    resize();
    expect(scrollTo).toHaveBeenCalledTimes(2);
    expect(scrollTo).toHaveBeenLastCalledWith({ top: 908, behavior: "smooth" });
    expect(heading.focus).toHaveBeenCalledOnce();
  });

  it("the buyer's own wheel, touch or key ends it: no correction after that", () => {
    const top = { value: 900 };
    const { heading, scrollTo, listeners, resize, disconnect } = page(
      { value: 3000 },
      top,
    );
    scrollToResultsWhenReady(heading, false);
    expect([...listeners.keys()].sort()).toEqual([
      "keydown",
      "touchstart",
      "wheel",
    ]);
    listeners.get("wheel")?.();
    expect(disconnect).toHaveBeenCalled();
    expect(listeners.size).toBe(0);
    top.value = 980;
    resize();
    expect(scrollTo).toHaveBeenCalledOnce();
  });

  it("a page that never grows: scrolls anyway after the wait, once", () => {
    vi.useFakeTimers();
    const { heading, scrollTo } = page({ value: 1200 });
    scrollToResultsWhenReady(heading, false);
    vi.advanceTimersByTime(RESULTS_SCROLL_WAIT_MS);
    expect(scrollTo).toHaveBeenCalledOnce();
  });

  it("left before the page is ready: no scroll at all", () => {
    vi.useFakeTimers();
    const height = { value: 1200 };
    const { heading, scrollTo, resize } = page(height);
    const cleanup = scrollToResultsWhenReady(heading, false);
    cleanup();
    height.value = 3000;
    resize();
    vi.advanceTimersByTime(RESULTS_SCROLL_WAIT_MS);
    expect(scrollTo).not.toHaveBeenCalled();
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

  it("?sort=newest is only an order: «Усі товари» with the count, focusable by script", () => {
    const html = page("?sort=newest");
    expect(html).toMatch(/<h2[^>]*tabindex="-1"[^>]*>Усі товари/);
    expect(html).toMatch(/Усі товари.*2 товари/);
    expect(html).not.toMatch(/<h2[^>]*>Новинки/);
  });

  it("«Категорії»: a category's name; «Усі товари» without one", () => {
    expect(page("?category=dresses", "/categories")).toMatch(/<h2[^>]*>Сукні/);
    expect(page("", "/categories")).toMatch(/<h2[^>]*>Усі товари/);
  });

  it("the home page never: always «Усі товари»", () => {
    expect(page("?category=dresses")).toMatch(/<h2[^>]*>Усі товари/);
  });

  it("a chosen category's name, else «Усі товари» (ADR-0036: «Новинки» is ?new=true)", () => {
    expect(catalogTitle("dresses")).toBe("Сукні");
    expect(catalogTitle(null)).toBe("Усі товари");
  });
});
