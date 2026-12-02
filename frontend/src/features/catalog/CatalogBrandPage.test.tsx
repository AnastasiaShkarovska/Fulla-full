import { describe, expect, it, vi } from "vitest";
import { readFileSync } from "node:fs";
import { isValidElement, type ReactElement, type ReactNode } from "react";
import { renderToString } from "react-dom/server";
import { Link, MemoryRouter } from "react-router";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { FeedCard } from "../../api/types";
import { toggleFavorite } from "../../shared/productLists";
import { feedQueryKey } from "../feed/FeedPage";
import { BrandHeader, CatalogPage } from "./CatalogPage";
import { countActiveFilters, parseFilters } from "./catalog";
import { ProductCard } from "../../shared/ProductCard/ProductCard";
import {
  ProductCardFront,
  type ProductCardFrontProps,
} from "../../shared/ProductCard/ProductCardFront";
import { CatalogTile, CatalogTileView } from "./CatalogTile";

// The heart's action is spied on: a click on the brand name must never reach it.
vi.mock("../../shared/productLists", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../../shared/productLists")>()),
  toggleFavorite: vi.fn(),
}));

// The tile is also called as a plain function below: its entrance animation is not under test.
vi.mock("../../shared/reveal", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../../shared/reveal")>()),
  useReveal: () => () => undefined,
}));

type AnyProps = Record<string, unknown> & { children?: ReactNode };

function elements(node: ReactNode): ReactElement<AnyProps>[] {
  if (Array.isArray(node)) return node.flatMap(elements);
  if (!isValidElement<AnyProps>(node)) return [];
  return [node, ...elements(node.props.children)];
}

const card = (id: string, brandName: string, priceUah = 1000): FeedCard => ({
  id,
  name: `Товар ${id}`,
  brandName,
  priceUah,
  photoUrl: "https://img.example/x.jpg",
  productUrl: "https://brand.example/x",
});

const CATALOGUE = [
  card("m1", "MINT", 1200),
  card("m2", "Mint ", 3400),
  card("g1", "Gunia", 900),
  card("b1", "Barricade", 2000),
];

/** The whole home page at `url`, with the catalogue already loaded. */
function page(url: string) {
  const client = new QueryClient();
  client.setQueryData(feedQueryKey, { items: CATALOGUE });
  return renderToString(
    <QueryClientProvider client={client}>
      <MemoryRouter initialEntries={[url]}>
        <CatalogPage />
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

const productNames = (markup: string) =>
  [...markup.matchAll(/title="(Товар \w+)"/g)].map((match) => match[1]);

describe("brand name on a catalogue tile", () => {
  it("is a link to /?brand=<key> with «Увесь одяг бренду …»", () => {
    const markup = renderToString(
      <MemoryRouter>
        <CatalogTile
          card={card("x", "  Cher'17 ")}
          isFavorite={false}
          index={0}
        />
      </MemoryRouter>,
    );
    const link = markup.match(/<a [^>]*>/)?.[0] ?? "";
    expect(link).toContain('href="/?brand=cher%2717"');
    expect(link).toContain('aria-label="Увесь одяг бренду Cher&#x27;17"');
  });

  it("a click on it scrolls to the top and does not like the product", () => {
    const scrollTo = vi.fn();
    vi.stubGlobal("window", { scrollTo });
    const onLike = vi.fn();
    const onOpen = vi.fn();
    const tree = CatalogTileView({
      card: card("x", "MINT"),
      isFavorite: false,
      onLike,
      onOpen,
    });
    // The tile is the shared ProductCard: its front (hook-free) holds the brand link.
    const productCard = elements(tree).find(
      (element) => element.type === ProductCard,
    );
    const link = elements(
      ProductCardFront({
        ...(productCard?.props as unknown as ProductCardFrontProps),
        onFlip: () => {},
      }),
    ).find((element) => element.type === Link);
    try {
      expect(link?.props.to).toBe("/?brand=mint");
      const event = { stopPropagation: vi.fn() };
      (link?.props.onClick as (e: typeof event) => void)(event);
      // …and never reaches the card's «Відкрити картку» under it.
      expect(event.stopPropagation).toHaveBeenCalledOnce();
      expect(scrollTo).toHaveBeenCalledWith({ top: 0 });
      // neither a like nor the full card (the link is not inside «Відкрити картку»)
      expect(productCard?.props.brandLink).toEqual({
        href: "/?brand=mint",
        label: "Увесь одяг бренду MINT",
      });
      expect(onLike).not.toHaveBeenCalled();
      expect(onOpen).not.toHaveBeenCalled();
      expect(toggleFavorite).not.toHaveBeenCalled();
    } finally {
      vi.unstubAllGlobals();
    }
  });
});

describe("brand page (/?brand=<key>)", () => {
  it("shows the brand heading, «← Увесь каталог», only its products, no banner", () => {
    const markup = page("/?brand=mint");
    expect(markup).toMatch(/<a[^>]*href="\/"[^>]*>.*Увесь каталог<\/a>/);
    // No «Бренд» caption any more: the name speaks for itself.
    expect(markup).not.toMatch(/>Бренд</);
    expect(markup).toMatch(/<h1[^>]*>MINT<\/h1>/);
    expect(markup).toContain("2 товари");
    // The brand page keeps the server order (no shuffle).
    expect(productNames(markup)).toEqual(["Товар m1", "Товар m2"]);
    expect(markup).not.toContain("Почати свайпати");
    expect(markup).not.toContain('href="/feed"');
    // No chip for the brand the heading already names.
    expect(markup).not.toContain("Скинути фільтр: бренд");
    expect(markup).not.toContain("Усі товари</h2>");
  });

  it("with a price added: the ordinary catalogue; the two filters are counted on «Фільтри»", () => {
    const markup = page("/?brand=mint&maxPrice=2000");
    expect(markup).toContain("Почати свайпати");
    expect(markup).not.toContain("Увесь каталог</a>");
    // The chips are in the filter panel («Застосовані фільтри»), not on the screen.
    expect(markup).not.toContain("Скинути фільтр:");
    // «Фільтри» and its badge are in the header now (shared/headerFilters.ts), not here.
    expect(markup).not.toContain('aria-controls="catalog-filters"');
    expect(
      countActiveFilters(
        parseFilters(new URLSearchParams("brand=mint&maxPrice=2000")),
      ),
    ).toBe(2);
    expect(productNames(markup)).toEqual(["Товар m1"]);
  });

  it("with a second brand: the ordinary catalogue, both brands counted on «Фільтри»", () => {
    const markup = page("/?brand=mint&brand=gunia");
    expect(markup).toContain("Почати свайпати");
    expect(
      countActiveFilters(
        parseFilters(new URLSearchParams("brand=mint&brand=gunia")),
      ),
    ).toBe(2);
    // The ordinary catalogue: the order is random per visit, compare the set.
    expect(productNames(markup).sort()).toEqual([
      "Товар g1",
      "Товар m1",
      "Товар m2",
    ]);
  });

  it("an unknown brand: «Товарів цього бренду поки немає» and «← Увесь каталог»", () => {
    const markup = page("/?brand=nobody");
    expect(markup).toContain("Товарів цього бренду поки немає");
    expect(markup).toMatch(/href="\/"[^>]*>.*Увесь каталог<\/a>/);
    expect(productNames(markup)).toEqual([]);
    expect(markup).not.toContain("Почати свайпати");
  });

  it("the home page without filters is unchanged", () => {
    const markup = page("/");
    expect(markup).toContain("Почати свайпати");
    expect(markup).toContain("Усі товари");
    expect(productNames(markup)).toHaveLength(4);
  });
});

describe("brand page header layout (CSS)", () => {
  const css = readFileSync(
    "src/features/catalog/CatalogPage.module.css",
    "utf8",
  );
  const tokens = readFileSync("src/shared/tokens.css", "utf8");
  const tablet = css.slice(
    css.indexOf("@media (min-width: 768px)", css.indexOf(".brandHeader")),
  );
  const rule = (source: string, selector: string) =>
    new RegExp(`\\${selector}\\s*\\{([^}]*)\\}`).exec(source)?.[1] ?? "";

  it("link, name and count are siblings: the count is no longer under the name", () => {
    const markup = renderToString(
      <MemoryRouter>
        <BrandHeader label="MINT" count={2} />
      </MemoryRouter>,
    );
    expect(markup).toMatch(
      /<\/a><h1[^>]*>MINT<\/h1><span[^>]*brandCount[^>]*>2 товари<\/span><\/header>/,
    );
  });

  it("from 768px: one row 1fr | auto (capped) | 1fr — link left, name centred, count right of it on the baseline", () => {
    const header = rule(tablet, ".brandHeader");
    // fit-content(): the middle column is as wide as the name, like auto, but a long name wraps
    // at --container-narrow, so the count stays right next to it.
    expect(header).toMatch(
      /grid-template-columns:\s*minmax\(0, 1fr\) fit-content\(var\(--container-narrow\)\)\s*minmax\(0, 1fr\);/,
    );
    expect(header).toMatch(/align-items: baseline;/);
    expect(rule(tablet, ".backLink")).toMatch(/grid-column: 1;/);
    expect(rule(tablet, ".brandTitle")).toMatch(/grid-column: 2;/);
    const count = rule(tablet, ".brandCount");
    expect(count).toMatch(/grid-column: 3;/);
    expect(count).toMatch(/justify-self: start;/);
  });

  it("phone: one column — the link at the top left, name and count centred under it", () => {
    const header = rule(css, ".brandHeader");
    expect(header).toMatch(/grid-template-columns: minmax\(0, 1fr\);/);
    expect(header).toMatch(/justify-items: center;/);
    expect(rule(css, ".backLink")).toMatch(/justify-self: start;/);
  });

  it("the name is one step above h1, the count smaller and muted; only tokens", () => {
    expect(rule(css, ".brandTitle")).toMatch(
      /font-size: var\(--font-size-display\);/,
    );
    expect(tokens).toMatch(
      /--font-size-display: clamp\(1\.75rem, 7vw, 3rem\);/,
    );
    const count = rule(css, ".brandCount");
    expect(count).toMatch(/color: var\(--color-text-muted\);/);
    expect(count).toMatch(/font-size: var\(--font-size-sm\);/);
    expect(css).not.toMatch(/brandKicker|brandTitleRow/);
  });
});
