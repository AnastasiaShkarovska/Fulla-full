import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { readFileSync } from "node:fs";
import type { ReactNode } from "react";
import { renderToString } from "react-dom/server";
import { MemoryRouter } from "react-router";
import { describe, expect, it, vi } from "vitest";
import type { AppConfig, FeedCard, PublicVariants } from "../../api/types";
import { CatalogTileView } from "../../features/catalog/CatalogTile";
import { SwipeCard } from "../../features/feed/SwipeCard";
import { ProductModalView } from "../SavedProducts/ProductModal";
import { SavedProductsView } from "../SavedProducts/SavedProducts";
import { initialSavedProductsState } from "../SavedProducts/savedProductsState";
import { appConfigQueryKey } from "../appConfig";
import { createCardTap, NO_FLIP_SELECTOR } from "./cardTap";

// The ONE open product card (CLAUDE.md «Картка товару — один спільний компонент»): the swipe
// feed and the product modal of the catalogue, brands, categories, search and «Вподобане»
// show the same card; only what is around it differs.

const card: FeedCard = {
  id: "p1",
  name: "Сукня льняна",
  brandName: "Lileya",
  priceUah: 2400,
  photoUrl: "https://img.example/p1.jpg",
  productUrl: "https://lileya.example/dress",
  colors: [{ name: "Білий", hex: "#ffffff" }],
  material: "Льон 100%",
  description: "Вільний крій",
  sizes: [
    { label: "S", available: true },
    { label: "M", available: true },
    { label: "L", available: false },
  ],
};

/** The <article> of the card in some markup (the card itself, without its wrapper). */
function articleOf(html: string): string {
  const start = html.indexOf("<article");
  const end = html.indexOf("</article>", start);
  expect(start).toBeGreaterThanOrEqual(0);
  return html.slice(start, end + "</article>".length);
}

const inSwipe = () =>
  articleOf(
    renderToString(
      <SwipeCard
        card={card}
        exit={null}
        onSwipe={() => true}
        onExited={() => {}}
        flipped={false}
        onFlippedChange={() => {}}
      />,
    ),
  );

const inModal = () =>
  articleOf(
    renderToString(
      <ProductModalView
        product={card}
        onClose={() => {}}
        titleId="modal-title"
        reduceMotion
      />,
    ),
  );

describe("the open card is the same in the swipe feed and in the modal", () => {
  it("the same markup, to the attribute (the modal only names its dialog by the title)", () => {
    expect(inModal().replace(' id="modal-title"', "")).toBe(inSwipe());
  });

  for (const [where, html] of [
    ["the swipe feed", inSwipe],
    ["the modal (catalogue, brands, categories, search, «Вподобане»)", inModal],
  ] as const) {
    it(`${where}: «Перевернути», no ♥, the back with the details`, () => {
      const markup = html();
      expect(markup).toContain('data-layout="full"');
      // Front: «ПЕРЕВЕРНУТИ» at the bottom of the info.
      expect(markup).toMatch(
        /<button[^>]*data-side="front"[^>]*>[\s\S]*?Перевернути<\/button>/,
      );
      // No ♥ anywhere on the open card.
      expect(markup).not.toMatch(/_heart_/);
      expect(markup).not.toContain("aria-pressed");
      // Back: «ДЕТАЛІ ТОВАРУ», sizes, material, description, the brand site, «НАЗАД».
      const back = markup.slice(markup.indexOf("_back_"));
      for (const text of [
        "Деталі товару",
        "Розміри",
        "Матеріал",
        "Льон 100%",
        "Опис",
        "Вільний крій",
        "Перейти на сайт бренду",
      ]) {
        expect(back).toContain(text);
      }
      expect(back).toMatch(
        /<button[^>]*data-side="back"[^>]*>[\s\S]*?Назад<\/span><\/button>/,
      );
    });
  }

  it("no «Покупка — на сайті бренду» under the modal", () => {
    const html = renderToString(
      <ProductModalView
        product={card}
        onClose={() => {}}
        titleId="t"
        reduceMotion
      />,
    );
    expect(html).not.toContain("Покупка — на сайті бренду");
  });
});

describe("the grid tile is the same in the catalogue and «Вподобане»", () => {
  it("the same tile markup; only the corner button differs (♥ / «✕»)", () => {
    const catalogue = articleOf(
      renderToString(
        <MemoryRouter>
          <CatalogTileView
            card={card}
            isFavorite
            onOpen={() => {}}
            onLike={() => {}}
          />
        </MemoryRouter>,
      ),
    );
    const favorites = articleOf(
      renderToString(
        <MemoryRouter>
          <SavedProductsView
            titleId="favorites-title"
            title="Вподобане"
            items={[card]}
            emptyText="—"
            emptyLinks={[]}
            listLabel="Вподобані товари"
            removeLabel="Прибрати з вподобаного"
            onRemove={() => {}}
            state={initialSavedProductsState}
            dispatch={() => {}}
            reduceMotion
            requestFocus={() => {}}
          />
        </MemoryRouter>,
      ),
    );
    // The button in the photo's corner: ♥ in the catalogue, «✕» on «Вподобане» (which has no
    // ♥ on the back either).
    const cornerButton = /<button[^>]*class="_heart_[^"]*"[^>]*>.*?<\/button>/g;
    expect(catalogue).toMatch(cornerButton);
    expect(favorites).toMatch(cornerButton);
    const withoutCorner = (html: string) => html.replace(cornerButton, "");
    expect(withoutCorner(favorites)).toBe(withoutCorner(catalogue));
    expect(favorites).toContain("data-corner-action");
    expect(favorites).not.toContain("aria-pressed");
    expect(catalogue).toContain('data-layout="tile"');
    expect(catalogue).not.toContain("data-flip-button");
  });
});

// ADR-0029: the back of the open card puts «Додати в кошик» in the centre of its bottom row,
// with «НАЗАД» in the same row; «Перейти на сайт бренду» only while the card can't be bought.
describe("the back of the open card: «Додати в кошик»", () => {
  const variants = (purchasable: boolean): PublicVariants => ({
    productId: card.id,
    purchasable,
    variants: [
      { id: "v-s", size: "S", color: "", available: true },
      { id: "v-m", size: "M", color: "", available: true },
      { id: "v-l", size: "L", color: "", available: false },
    ],
  });

  /** The page as the app renders it, /api/config and the card's sizes already answered. */
  function inApp(
    node: ReactNode,
    checkoutEnabled: boolean,
    purchasable = true,
  ): string {
    const client = new QueryClient();
    const config: AppConfig = { checkoutEnabled };
    client.setQueryData(appConfigQueryKey, config);
    client.setQueryData(["variants", card.id], variants(purchasable));
    return renderToString(
      <QueryClientProvider client={client}>
        <MemoryRouter>{node}</MemoryRouter>
      </QueryClientProvider>,
    );
  }

  const swipe = () => (
    <SwipeCard
      card={card}
      exit={null}
      onSwipe={() => true}
      onExited={() => {}}
      flipped
      onFlippedChange={() => {}}
    />
  );
  const modal = () => (
    <ProductModalView
      product={card}
      onClose={() => {}}
      titleId="modal-title"
      reduceMotion
    />
  );
  const backOf = (html: string) => {
    const article = articleOf(html);
    return article.slice(article.indexOf("_back_"));
  };

  for (const [where, page] of [
    ["the swipe feed", swipe],
    ["the modal", modal],
  ] as const) {
    it(`${where}: «‹ Назад» on the left, «Додати в кошик» in the rest of the row, no «Перейти на сайт бренду»`, () => {
      const back = backOf(inApp(page(), true));
      expect(back).not.toContain("Перейти на сайт бренду");
      expect(back).not.toMatch(/_brandSite_/);
      // «‹ Назад» first in the bottom row, the cart (with a bag) right of it; the price just
      // above the row. One cart button only.
      expect(back).toMatch(
        /_backPrice_[^"]*">[^<]*<\/p><div class="[^"]*_backBar_[^"]*"><button[^>]*data-side="back"[^>]*>[\s\S]*?Назад<\/span><\/button><div class="[^"]*_backMain_[^"]*"><button[^>]*_cardAdd_[^>]*><svg[\s\S]*?<\/svg>Додати в кошик<\/button><\/div><\/div>/,
      );
      expect(back.split("data-cart-add").length - 1).toBe(1);
      // «Запитати бренд» is a small link beside the sizes, not a big button under the cart.
      expect(back.indexOf("data-ask-brand")).toBeLessThan(
        back.indexOf("_backBar_"),
      );
      // The size buttons sit in «ОБЕРІТЬ РОЗМІР», only the size, no circles over them; a
      // sold-out size can't be chosen; no «під замовлення» anywhere.
      const sizes = back.slice(
        back.indexOf("Оберіть розмір"),
        back.indexOf("_backBar_"),
      );
      expect(sizes).toMatch(/role="group" aria-label="Розмір"/);
      expect(sizes).toMatch(
        /<button[^>]*disabled=""[^>]*><span>L<\/span><\/button>/,
      );
      expect(sizes).not.toMatch(/_dot_/);
      expect(back).not.toMatch(/під замовлення/i);
      // Nothing under the modal's card: the card is the only place of the button.
      expect(
        inApp(page(), true).match(/Додати в кошик|>В кошик</g),
      ).toHaveLength(1);
    });

    it(`${where}: «Перейти на сайт бренду» in its place while checkout is off`, () => {
      const back = backOf(inApp(page(), false));
      expect(back).not.toContain("Додати в кошик");
      expect(back).toMatch(
        /_backMain_[^"]*"><a[^>]*_brandSite_[^>]*>Перейти на сайт бренду/,
      );
    });

    it(`${where}: «Перейти на сайт бренду» for a card not sold on FULLA`, () => {
      const back = backOf(inApp(page(), true, false));
      expect(back).not.toContain("Додати в кошик");
      expect(back).toMatch(
        /_backMain_[^"]*"><a[^>]*_brandSite_[^>]*>Перейти на сайт бренду/,
      );
    });
  }

  it("a click on «Додати в кошик» neither flips nor swipes the card", () => {
    const back = backOf(inApp(swipe(), true));
    const button = /<button[^>]*_cardAdd_[^>]*>/.exec(back)?.[0] ?? "";
    expect(button).toContain('data-no-flip=""');
    expect(button).toContain('data-no-swipe=""');
    expect(NO_FLIP_SELECTOR).toContain("[data-no-flip]");

    // The card's tap: a click whose target lies inside the button is the button's own.
    const tap = createCardTap();
    const onFlip = vi.fn();
    tap.pointerDown({ clientX: 10, clientY: 10, timeStamp: 0 });
    const flipped = tap.click(
      {
        clientX: 10,
        clientY: 10,
        timeStamp: 50,
        target: {
          closest: (selector: string) =>
            selector.split(",").some((part) => part.trim() === "[data-no-flip]")
              ? {}
              : null,
        },
      },
      { active: true, onFlip },
    );
    expect(flipped).toBe(false);
    expect(onFlip).not.toHaveBeenCalled();
  });

  it("the look: cherry with white capitals and a bag, the site's button height, two thirds of the row", () => {
    const cart = readFileSync("src/shared/cart/AddToCart.module.css", "utf8");
    const rule = /\.cardAdd \{([^}]*)\}/.exec(cart)?.[1] ?? "";
    for (const part of [
      "background-color: var(--color-cherry);",
      "color: var(--color-fixed-white);",
      "height: var(--control-height);",
      "text-transform: uppercase;",
      "letter-spacing: 0.06em;",
    ]) {
      expect(rule).toContain(part);
    }
    const css = readFileSync(
      "src/shared/ProductCard/ProductCard.module.css",
      "utf8",
    );
    expect(css).toMatch(/\.backMain \{[^}]*flex: 1 1 auto;/);
    expect(css).toMatch(
      /\.card\[data-layout="full"\] \.backMain \{[^}]*flex: 2 1 0;/,
    );
    expect(css).not.toMatch(/\.backBar \{[^}]*border-top/);
  });

  it("the back's layout: two columns past a thin line on a wide card, one under the other on a phone", () => {
    const css = readFileSync(
      "src/shared/ProductCard/ProductCard.module.css",
      "utf8",
    );
    const wide = css.slice(
      css.indexOf(
        "@container (min-width: 520px) {\n  /* A wide card (laptop): two columns.",
      ),
    );
    // Phone first: one column (only the name and the brand share a row); «‹» and «Додати в
    // кошик» in one row everywhere.
    expect(css).toMatch(
      /\.back \.backColumns \{[^}]*grid-template-areas:\s*"name brand"\s*"left left"\s*"right right";/,
    );
    expect(css).toMatch(
      /\.card\[data-layout="full"\] \.backBar \{[^}]*flex-direction: row;/,
    );
    expect(wide).toMatch(
      /\.back \.backColumns \{[^}]*grid-template-columns: minmax\(0, 1fr\) minmax\(0, 1fr\);[^}]*column-gap: var\(--space-4\);/,
    );
    expect(wide).toMatch(
      /\.backSideCol \{[^}]*padding-left: var\(--space-4\);[^}]*border-left: var\(--border-width\) solid/,
    );
    expect(css).not.toMatch(
      /flex-direction: column;[^}]*\}\s*\.card\[data-layout="full"\] \.backMain/,
    );
    // The price: large and heavy, at the bottom.
    expect(css).toMatch(
      /\.back \.backPrice \{[^}]*font-size: 38px;[^}]*font-weight: 900;/,
    );
    // The size buttons: compact squares, only the size; the chosen one black.
    const cart = readFileSync("src/shared/cart/AddToCart.module.css", "utf8");
    expect(cart).toMatch(
      /\.chip\.compactChip \{[^}]*min-width: 52px;[^}]*height: 40px;[^}]*font-size: 14px;/,
    );
    expect(cart).toMatch(
      /\.chip\.compactChip\.chipSelected \{[^}]*background-color: var\(--color-black\);[^}]*color: var\(--color-white\);/,
    );
    // The confirmation under the buttons is dark text on the white card.
    expect(cart).not.toMatch(
      /(^|\n)\.message \{[^}]*color: var\(--color-on-primary\)/,
    );
  });
});
