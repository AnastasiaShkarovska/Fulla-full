import { describe, expect, it, vi } from "vitest";
import { renderToString } from "react-dom/server";
import { MemoryRouter } from "react-router";
import type { FeedCard } from "../../api/types";
import { CatalogTile } from "../../features/catalog/CatalogTile";
import { productCardTexts as t } from "../messages.uk";
import { ProductCard } from "./ProductCard";

vi.mock("../reveal", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../reveal")>()),
  useReveal: () => () => undefined,
}));

const PHOTO =
  "https://media2.vsisvoi.ua/uploads/catalog/products/2022/03/30/1104/a.jpg";

const card: FeedCard = {
  id: "p1",
  name: "Сукня льняна",
  brandName: "Бренд А",
  priceUah: 2400,
  photoUrl: PHOTO,
  productUrl: "https://brand-a.example/dress",
};

const productCard = (value: FeedCard) =>
  renderToString(<ProductCard card={value} />);

const catalogTile = (value: FeedCard) =>
  renderToString(
    <MemoryRouter>
      <CatalogTile card={value} isFavorite={false} index={0} />
    </MemoryRouter>,
  );

const photoImg = (html: string) =>
  html.match(/<img[^>]*src="https:\/\/media2[^"]*"[^>]*>/)?.[0] ?? "";

describe.each([
  ["ProductCard", productCard],
  ["CatalogTile", catalogTile],
])("%s photo", (_name, render) => {
  it("loads the brand's photo without sending a Referer", () => {
    const img = photoImg(render(card));
    expect(img).toContain(`src="${PHOTO}"`);
    expect(img).toMatch(/referrerPolicy="no-referrer"/i);
  });

  it("shows the FULLA placeholder instead of an <img> without a photo URL", () => {
    const html = render({ ...card, photoUrl: " " });
    expect(photoImg(html)).toBe("");
    expect(html).toContain(`aria-label="${t.photoPlaceholder}"`);
    expect(html).toContain(">FULLA</span>");
  });
});
