import { readFileSync } from "node:fs";
import { renderToString } from "react-dom/server";
import { describe, expect, it } from "vitest";
import type { FeedCard } from "../../api/types";
import { CompleteTheLookView } from "./CompleteTheLook";
import { TryOnDialogView } from "./TryOn";

// «Доповни образ» under the try-on picture (GET /api/products/{id}/complete-the-look).

const card = (id: string, name: string, priceUah = 1200): FeedCard => ({
  id,
  name,
  brandName: "Бренд",
  priceUah,
  photoUrl: `https://img.example/${id}.jpg`,
  productUrl: `https://brand.example/${id}`,
});

const shirt = card("shirt", "Сорочка біла", 1500);
const top = card("top", "Топ чорний", 900);
const noop = () => {};

const view = (items: FeedCard[]) =>
  renderToString(
    <CompleteTheLookView
      productName="Спідниця міді"
      items={items}
      onOpen={noop}
      onPick={noop}
      titleId="look-title"
    />,
  );

describe("«Доповни образ»", () => {
  it("the title and a row of things: photo and price", () => {
    const html = view([shirt, top]);
    expect(html).toContain(">Доповни образ</h3>");
    expect(html).toContain('aria-label="Що пасує до «Спідниця міді»"');
    expect(html).toContain('src="https://img.example/shirt.jpg"');
    expect(html).toContain("1500 грн</span>");
    expect(html.match(/<li /g)?.length).toBe(2);
  });

  it("the name only in the photo's alt and the labels; no colour, brand, sizes or ♥", () => {
    const html = view([
      {
        ...shirt,
        colors: [{ name: "Молочний", hex: "#fffff0" }],
        sizes: [{ label: "XS", available: true }],
      },
    ]);
    expect(html).toContain('alt="Сорочка біла"');
    expect(html).toContain('aria-label="Відкрити картку «Сорочка біла», 1500');
    const text = html.replace(/<[^>]*>/g, "|");
    for (const hidden of ["Сорочка", "Бренд", "Молочний", "XS"]) {
      expect(text).not.toContain(hidden);
    }
    expect(html).not.toContain("Сподобалось");
  });

  it("on sale: the old price struck through beside the new one", () => {
    const html = view([{ ...shirt, oldPriceUah: 2000, discountPercent: 25 }]);
    expect(html).toMatch(/<s [^>]*>.*2000 грн<\/s>/);
    expect(html).toContain("1500 грн");
  });

  it("each has a small «Приміряти» under the photo's button, not inside it", () => {
    const html = view([shirt, top]);
    expect(html).toMatch(
      /<\/button><button[^>]*aria-label="Приміряти «Сорочка біла» на своєму фото"[^>]*data-look-try-on="shirt"/,
    );
  });

  it("nothing at all when nothing goes with it", () => {
    expect(view([])).toBe("");
  });

  it("is in the try-on window while the picture still loads", () => {
    const html = renderToString(
      <TryOnDialogView
        titleId="t"
        productName="Спідниця міді"
        productPhotoUrl="https://img.example/skirt.jpg"
        photoUrl="/api/me/try-on-photo"
        state={{ kind: "loading" }}
        onClose={noop}
        onRetry={noop}
        look={<p data-look="">look</p>}
      />,
    );
    expect(html).toContain("Приміряємо");
    expect(html.indexOf("data-look")).toBeGreaterThan(
      html.indexOf("Приміряємо"),
    );
  });

  it("the photo fills a 3:4 box from its top; the row scrolls sideways", () => {
    const css = readFileSync("src/shared/plus/TryOn.module.css", "utf8");
    const row = css.slice(css.indexOf(".lookRow {"));
    expect(row.slice(0, row.indexOf("}"))).toContain("overflow-x: auto");
    expect(css).toMatch(/\.lookPhoto \{[^}]*aspect-ratio: 3 \/ 4/);
    expect(css).toMatch(
      /\.lookPhoto img \{\s*object-fit: cover;\s*object-position: top/,
    );
  });
});
