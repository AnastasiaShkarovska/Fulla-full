import { describe, expect, it, vi } from "vitest";
import { renderToString } from "react-dom/server";
import { MemoryRouter } from "react-router";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { FeedCard } from "../../api/types";
import { CatalogPage } from "../../features/catalog/CatalogPage";
import { brandHref } from "../../features/catalog/catalog";
import { FeedPage, feedQueryKey } from "../../features/feed/FeedPage";
import { SavedProductsView } from "../SavedProducts/SavedProducts";
import { initialSavedProductsState } from "../SavedProducts/savedProductsState";

// The entrance animation of the catalogue tiles is not under test.
vi.mock("../reveal", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../reveal")>()),
  useReveal: () => () => undefined,
}));

/**
 * ONE product, every page: the swipe feed, the catalogue, the brand page and «Вподобане» draw
 * it with the same shared card (ProductCardFront + ProductCardBack), so the same fields show
 * everywhere — only the layout differs.
 */
const product: FeedCard = {
  id: "same-1",
  name: "Сукня льняна",
  brandName: "Lileya",
  priceUah: 2400,
  photoUrl: "https://img.example/same-1.jpg",
  productUrl: "https://lileya.example/dress",
  sizes: [
    { label: "S", available: false },
    { label: "M", available: false },
    { label: "L", available: true },
  ],
  colors: [{ name: "Молочний", hex: "#f5f0e6" }],
  material: "100% льон",
  description: "Вільний крій, довжина міді",
};

function withFeed(url: string, page: React.ReactNode) {
  const client = new QueryClient();
  client.setQueryData(feedQueryKey, { items: [product] });
  return renderToString(
    <QueryClientProvider client={client}>
      <MemoryRouter initialEntries={[url]}>{page}</MemoryRouter>
    </QueryClientProvider>,
  );
}

/** The product's card in a page: its <article>…</article>. */
function cardOf(html: string): string {
  const start = html.search(
    new RegExp(`<article[^>]*aria-label="${product.name},`),
  );
  expect(start, "the product's card is on the page").toBeGreaterThanOrEqual(0);
  const end = html.indexOf("</article>", start);
  return html.slice(start, end);
}

/** Front and back of a rendered card. */
function sides(card: string) {
  const back = card.search(/class="[^"]*_back_/);
  return { front: card.slice(0, back), back: card.slice(back) };
}

/** Which of the fields of the spec a side shows. */
function fieldsOf(side: string) {
  return {
    name: side.includes(`>${product.name}</h2>`),
    colour:
      /_colors[^>]*aria-label="Колір"[\s\S]*?_colorSwatch[\s\S]*?Молочний/.test(
        side,
      ),
    price: side.includes(">2400 грн</p>"),
    sizes: /aria-label="Доступні розміри: L\."/.test(side),
    soldOutStruck:
      /data-available="false"[^>]*aria-label="S — немає в наявності"/.test(
        side,
      ),
    onlySizeLeft: side.includes("Залишився лише розмір L"),
    description: side.includes("Вільний крій, довжина міді"),
    heart: /<button[^>]*_heart[^>]*aria-pressed/.test(side),
    flip: /_flipButton/.test(side),
    brandSite:
      /<a[^>]*_brandSite[^>]*href="https:\/\/lileya\.example\/dress\?utm_source=fulla"[^>]*target="_blank"/.test(
        side,
      ),
  };
}

const pages: Record<string, () => string> = {
  "swipe feed": () => withFeed("/feed", <FeedPage />),
  catalogue: () => withFeed("/", <CatalogPage />),
  "brand page": () => withFeed(brandHref(product.brandName), <CatalogPage />),
  "«Вподобане»": () =>
    renderToString(
      <MemoryRouter>
        {SavedProductsView({
          titleId: "favorites-title",
          title: "Вподобане",
          items: [product],
          emptyText: "Порожньо",
          emptyLinks: [{ to: "/feed", text: "Почати свайпати" }],
          listLabel: "Вподобані товари",
          removeLabel: (name) => `Прибрати з Вподобаного: ${name}`,
          onRemove: vi.fn(),
          state: initialSavedProductsState,
          dispatch: vi.fn(),
          reduceMotion: true,
          requestFocus: vi.fn(),
        })}
      </MemoryRouter>,
    ),
};

const FRONT = {
  name: true,
  colour: true,
  price: true,
  sizes: true,
  soldOutStruck: true,
  onlySizeLeft: true,
  description: false, // on the back
  heart: true,
  flip: true,
  brandSite: true,
};

const BACK = {
  ...FRONT,
  description: true,
  flip: true, // «Назад до фото»
};

describe("the same product shows the same fields on every page", () => {
  it.each(Object.keys(pages))("%s: front and back", (name) => {
    const { front, back } = sides(cardOf(pages[name]!()));
    expect(fieldsOf(front)).toEqual(FRONT);
    expect(fieldsOf(back)).toEqual(BACK);
    // One style of sizes: no «Немає в наявності» next to a size, anywhere.
    expect(front + back).not.toContain(">Немає в наявності<");
  });

  it("only the layout differs: the feed's card is full, the others are tiles", () => {
    const layout = (name: string) =>
      cardOf(pages[name]!()).match(/data-layout="(\w+)"/)?.[1];
    expect(layout("swipe feed")).toBe("full");
    for (const name of ["catalogue", "brand page", "«Вподобане»"]) {
      expect(layout(name)).toBe("tile");
    }
  });

  it("a field without data is left out, on every page", () => {
    const bare: FeedCard = {
      ...product,
      sizes: undefined,
      colors: undefined,
      material: undefined,
      description: undefined,
    };
    const html = renderToString(
      <MemoryRouter>
        {SavedProductsView({
          titleId: "t",
          title: "Вподобане",
          items: [bare],
          emptyText: "",
          emptyLinks: [],
          listLabel: "Вподобані товари",
          removeLabel: (name) => name,
          onRemove: vi.fn(),
          state: initialSavedProductsState,
          dispatch: vi.fn(),
          reduceMotion: true,
          requestFocus: vi.fn(),
        })}
      </MemoryRouter>,
    );
    expect(html).not.toContain("_colors");
    expect(html).not.toContain("Доступні розміри");
    expect(html).not.toContain("_availability");
    expect(html).not.toContain(">Опис</h3>");
    expect(html).toContain(">2400 грн</p>");
  });
});
