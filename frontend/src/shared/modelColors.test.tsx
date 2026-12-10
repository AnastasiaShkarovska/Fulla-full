import { renderToString } from "react-dom/server";
import { describe, expect, it } from "vitest";
import type { FeedCard, ModelColor } from "../api/types";
import {
  closeAction,
  colorStepState,
  productOfUrl,
} from "../features/catalog/productParam";
import { pendingCards } from "../features/feed/queue";
import { cardOfColor, cardWithColor, oneCardPerModel } from "./modelColors";
import { ProductCard } from "./ProductCard/ProductCard";

// Colour switching on the open card (api.md §2.2 modelKey / modelColors).

const colors: ModelColor[] = [
  {
    colorKey: "блакитний",
    label: "блакитний",
    hex: "#9BC7E8",
    productId: "blue",
    photoUrl: "https://img.example/blue.jpg",
    available: true,
  },
  {
    colorKey: "жовтий",
    label: "жовтий",
    hex: "#F2C94C",
    productId: "yellow",
    photoUrl: "https://img.example/yellow.jpg",
    available: true,
  },
  {
    colorKey: "зелений",
    label: "зелений",
    hex: "#2E7D32",
    productId: "green",
    photoUrl: "https://img.example/green.jpg",
    available: false,
    name: "Жіноча бавовняна футболка зелена",
    priceUah: 790,
    productUrl: "https://brand.example/green",
    sizes: [{ label: "S", available: false }],
  },
  {
    colorKey: "білий",
    label: "білий",
    hex: "#FFFFFF",
    productId: null,
    photoUrl: null,
    available: false,
  },
];

const card = (id: string, name: string, extra: Partial<FeedCard> = {}) =>
  ({
    id,
    name,
    brandName: "Всі. Свої",
    priceUah: 800,
    photoUrl: `https://img.example/${id}.jpg`,
    productUrl: `https://brand.example/${id}`,
    modelKey: "m1",
    modelColors: colors,
    ...extra,
  }) satisfies FeedCard;

const blue = card("blue", "Жіноча бавовняна футболка блакитна", {
  colors: [
    { name: "блакитний", hex: "#9BC7E8" },
    { name: "білий", hex: "#FFFFFF" },
  ],
});
const yellow = card("yellow", "Жіноча бавовняна футболка жовта", {
  priceUah: 850,
});
const other = card("dress", "Сукня", {
  modelKey: undefined,
  modelColors: undefined,
});

describe("the card of a colour", () => {
  it("is the colour's card from the feed: its own name, photo and price", () => {
    expect(cardOfColor(blue, "yellow", [blue, yellow, other])).toBe(yellow);
    expect(cardOfColor(blue, "blue", undefined)).toBe(blue);
  });

  it("a colour that can't be ordered now: its own data from modelColors", () => {
    const green = cardOfColor(blue, "green", [blue, yellow]);
    expect(green).toMatchObject({
      id: "green",
      name: "Жіноча бавовняна футболка зелена",
      priceUah: 790,
      photoUrl: "https://img.example/green.jpg",
      productUrl: "https://brand.example/green",
      sizes: [{ label: "S", available: false }],
      colors: [
        { name: "зелений", hex: "#2E7D32" },
        { name: "білий", hex: "#FFFFFF" },
      ],
    });
  });

  it("never a wrong photo: no card for a colour without one, or one not loaded", () => {
    expect(cardOfColor(blue, "nope", [blue])).toBeNull();
    expect(cardOfColor(blue, "yellow", [blue])).toBeNull();
  });
});

describe("one card per model in the grid and the swipe queue", () => {
  it("keeps the first colour of each model and every other card", () => {
    expect(oneCardPerModel([blue, other, yellow])).toEqual([blue, other]);
  });

  it("the queue drops a model once any of its colours was liked or skipped", () => {
    const progress = { viewedIds: ["yellow"], favoriteIds: ["yellow"] };
    expect(pendingCards([blue, other, yellow], progress)).toEqual([other]);
    expect(
      pendingCards([blue, other], progress, [blue, other, yellow]),
    ).toEqual([other]);
    expect(
      pendingCards([yellow, blue, other], { viewedIds: [], favoriteIds: [] }),
    ).toEqual([yellow, other]);
  });
});

describe("?product= of a colour", () => {
  it("a colour the list doesn't hold opens the card of its model", () => {
    const params = new URLSearchParams("product=green");
    expect(productOfUrl(params, [blue, other])).toBe(blue);
    expect(cardWithColor([other], "green")).toBeNull();
  });

  it("each colour chosen is a history entry; «×» goes back past them all", () => {
    const first = colorStepState({ productModal: true });
    expect(first).toEqual({ productModal: true, colorSteps: 1 });
    const second = colorStepState(first);
    expect(second).toEqual({ productModal: true, colorSteps: 2 });
    const params = new URLSearchParams("product=yellow");
    expect(closeAction(second, params)).toEqual({ kind: "back", steps: 3 });
    // Opened from a link: the address is replaced, «×» removes the param as before.
    expect(colorStepState(null)).toBeNull();
    expect(closeAction(null, params)).toMatchObject({ kind: "replace" });
  });
});

describe("the colour circles of the open card", () => {
  const html = renderToString(
    <ProductCard card={blue} layout="full" onSelectColor={() => {}} />,
  );

  it("are buttons; the shown colour is pressed and named", () => {
    expect(html).toMatch(
      /<button[^>]*aria-label="блакитний"[^>]*aria-pressed="true"[^>]*data-color-product="blue"/,
    );
    expect(html).toMatch(
      /<button[^>]*aria-label="жовтий"[^>]*aria-pressed="false"[^>]*data-color-product="yellow"/,
    );
    expect(html).toMatch(/_colorName_[^"]*"[^>]*>блакитний</);
  });

  it("a colour that can't be ordered is struck through but still a button", () => {
    expect(html).toMatch(
      /<button[^>]*aria-label="зелений — немає в наявності"[^>]*data-sold-out="true"/,
    );
  });

  it("a colour without its own photo is not a button", () => {
    expect(html).not.toMatch(/<button[^>]*aria-label="білий"/);
    expect(html).toMatch(/<span[^>]*data-static="true"[^>]*aria-label="білий"/);
  });

  it("the shown colour sold out: «Немає в наявності»", () => {
    const green = cardOfColor(blue, "green", [blue]);
    expect(green).not.toBeNull();
    const greenHtml = renderToString(
      <ProductCard card={green!} layout="full" onSelectColor={() => {}} />,
    );
    expect(greenHtml).toContain("Немає в наявності");
  });

  it("tiles and a card without the switch keep the plain colour list", () => {
    const tile = renderToString(<ProductCard card={blue} layout="tile" />);
    expect(tile).not.toContain("data-color-product");
    const plain = renderToString(<ProductCard card={blue} layout="full" />);
    expect(plain).not.toContain("data-color-product");
  });
});
