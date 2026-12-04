import { describe, expect, it, vi } from "vitest";
import { renderToString } from "react-dom/server";
import { MemoryRouter } from "react-router";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { FeedCard } from "../../api/types";
import { CatalogPage } from "../../features/catalog/CatalogPage";
import { brandHref } from "../../features/catalog/catalog";
import { FeedPage, feedQueryKey } from "../../features/feed/FeedPage";
import { ProductCard } from "./ProductCard";

// The entrance animation of the catalogue tiles is not under test.
vi.mock("../reveal", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../reveal")>()),
  useReveal: () => () => undefined,
}));

/**
 * ONE product, every page: the swipe feed, the catalogue and the brand page draw it with the
 * same shared card (ProductCardFront + ProductCardBack), so the same fields show everywhere —
 * only the layout differs. «Вподобане» has its own compact card (photo, name, brand, price, «✕»):
 * shared/SavedProducts.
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
    flip: /<button[^>]*data-flip-button/.test(side),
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
  flip: false, // «ПЕРЕВЕРНУТИ» is only on the open card (feed, modal), never on a tile
  brandSite: false, // only on the back
};

const BACK = {
  ...FRONT,
  description: true,
  brandSite: true,
};

/**
 * The open card (the swipe feed, the product modal): no ♥, «ПЕРЕВЕРНУТИ» at the
 * bottom of the info and «НАЗАД» in the same place on the back.
 */
const FEED_FRONT = { ...FRONT, heart: false, flip: true };
const FEED_BACK = { ...BACK, heart: false, flip: true };

describe("the same product shows the same fields on every page", () => {
  it.each(Object.keys(pages))("%s: front and back", (name) => {
    const { front, back } = sides(cardOf(pages[name]!()));
    const feed = name === "swipe feed";
    expect(fieldsOf(front)).toEqual(feed ? FEED_FRONT : FRONT);
    expect(fieldsOf(back)).toEqual(feed ? FEED_BACK : BACK);
    // One style of sizes: no «Немає в наявності» next to a size, anywhere.
    expect(front + back).not.toContain(">Немає в наявності<");
  });

  it("only the layout differs: the feed's card is full, the others are tiles", () => {
    const layout = (name: string) =>
      cardOf(pages[name]!()).match(/data-layout="(\w+)"/)?.[1];
    expect(layout("swipe feed")).toBe("full");
    for (const name of ["catalogue", "brand page"]) {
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
    const html = renderToString(<ProductCard card={bare} layout="tile" />);
    expect(html).not.toContain("_colors");
    expect(html).not.toContain("Доступні розміри");
    expect(html).not.toContain("_availability");
    expect(html).not.toContain(">Опис</h3>");
    expect(html).toContain(">2400 грн</p>");
  });
});

describe("♥ «В обране»: never on the swipe feed's cards", () => {
  it("neither the top card (both sides) nor the one under it; «Сподобалось» and «Не сьогодні» stay", () => {
    const client = new QueryClient();
    client.setQueryData(feedQueryKey, {
      items: [product, { ...product, id: "p2", name: "Друга сукня" }],
    });
    const html = renderToString(
      <QueryClientProvider client={client}>
        <MemoryRouter initialEntries={["/feed"]}>
          <FeedPage />
        </MemoryRouter>
      </QueryClientProvider>,
    );
    // Two cards on the deck, no ♥ on either.
    expect(html.match(/<article/g)).toHaveLength(2);
    expect(html).not.toMatch(/_heart_/);
    // The like / skip buttons beside the card do it, as the swipes do.
    expect(html).toMatch(
      /<button[^>]*aria-label="Сподобалось: зберегти й показати наступну річ"/,
    );
    expect(html).toMatch(
      /<button[^>]*aria-label="Не сьогодні: пропустити й показати наступну річ"/,
    );
  });

  it("the catalogue's tile keeps it", () => {
    expect(cardOf(pages.catalogue!())).toMatch(
      /<button[^>]*_heart_[^>]*aria-pressed="false"/,
    );
  });
});
