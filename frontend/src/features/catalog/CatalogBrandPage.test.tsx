import { describe, expect, it, vi } from "vitest";
import { readFileSync } from "node:fs";
import { isValidElement, type ReactElement, type ReactNode } from "react";
import { renderToString } from "react-dom/server";
import { MemoryRouter } from "react-router";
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
import { BrandName } from "../../shared/ProductCard/parts";
import {
  ProductTile,
  type ProductTileProps,
} from "../../shared/ProductCard/ProductTile";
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
  it("is a link to the brand's site in a new tab, not to /?brand=<key>", () => {
    const markup = renderToString(
      <MemoryRouter>
        <CatalogTile
          card={card("x", "  Cher'17 ")}
          isFavorite={false}
          index={0}
        />
      </MemoryRouter>,
    );
    const link =
      markup.match(/<a [^>]*aria-label="Відкрити сайт бренду[^>]*>/)?.[0] ?? "";
    expect(link).toContain('href="https://brand.example/?utm_source=fulla"');
    expect(link).toContain('target="_blank"');
    expect(link).toContain('rel="noopener noreferrer"');
    expect(link).toContain(
      'aria-label="Відкрити сайт бренду Cher&#x27;17 у новій вкладці"',
    );
    expect(markup).not.toContain('href="/?brand=');
  });

  it("a click on it does not like the product and does not open the full card", () => {
    const onLike = vi.fn();
    const onOpen = vi.fn();
    const tree = CatalogTileView({
      card: card("x", "MINT"),
      isFavorite: false,
      onLike,
      onOpen,
    });
    // The tile is the shared ProductTile → ProductCard: its front holds the brand name.
    const productTile = elements(tree).find(
      (element) => element.type === ProductTile,
    );
    const productCard = elements(
      ProductTile(productTile?.props as unknown as ProductTileProps),
    ).find((element) => element.type === ProductCard);
    const brandName = elements(
      ProductCardFront(productCard?.props as unknown as ProductCardFrontProps),
    ).find((element) => element.type === BrandName);
    expect(brandName?.props.card).toMatchObject({
      brandName: "MINT",
      productUrl: "https://brand.example/x",
    });
    expect(onLike).not.toHaveBeenCalled();
    expect(onOpen).not.toHaveBeenCalled();
    expect(toggleFavorite).not.toHaveBeenCalled();
  });
});

describe("brand page (/?brand=<key>)", () => {
  it("shows the brand heading, «← Увесь каталог», only its products, no banner", () => {
    const markup = page("/?brand=mint");
    expect(markup).toMatch(/<a[^>]*href="\/"[^>]*>.*Увесь каталог<\/a>/);
    // No «Бренд» caption in the heading any more: the name speaks for itself.
    const heading = markup.slice(0, markup.indexOf("</header>"));
    expect(heading).not.toMatch(/>Бренд</);
    // The row over the page: only «Фільтри · N», the brand counted; no quick chips.
    expect(markup).toContain('data-filters-count="">1<');
    expect(markup).not.toContain('aria-label="Бренд, вибрано"');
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
    // «Фільтри · 2» in the row of chips over the grid (shared/FiltersBar), not in the header.
    expect(markup).toContain('aria-controls="catalog-filters"');
    expect(markup).toContain('data-filters-count="">2<');
    // One row: the heading at the left, «Фільтри» right after it, at the right.
    expect(markup).toMatch(
      /Усі товари<span[^>]*>1 товар<\/span><\/h2><div data-filters-bar/,
    );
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
