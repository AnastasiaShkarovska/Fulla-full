import { renderToString } from "react-dom/server";
import { MemoryRouter } from "react-router";
import { describe, expect, it } from "vitest";
import type { FeedCard } from "../../api/types";
import { CatalogTileView } from "../../features/catalog/CatalogTile";
import { SwipeCard } from "../../features/feed/SwipeCard";
import { ProductModalView } from "../SavedProducts/ProductModal";
import { SavedProductsView } from "../SavedProducts/SavedProducts";
import { initialSavedProductsState } from "../SavedProducts/savedProductsState";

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
        /<button[^>]*data-side="back"[^>]*>[\s\S]*?Назад<\/button>/,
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
  it("the same tile markup; only the ♥ label and state differ", () => {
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
    const heartLabels = (html: string) =>
      html.replace(/(aria-label|title)="[^"]*вподоба[^"]*"/gi, '$1=""');
    expect(heartLabels(favorites)).toBe(heartLabels(catalogue));
    expect(catalogue).toContain('data-layout="tile"');
    expect(catalogue).not.toContain("data-flip-button");
  });
});
