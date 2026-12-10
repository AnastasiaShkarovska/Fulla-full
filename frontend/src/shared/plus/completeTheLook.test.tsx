import { readFileSync } from "node:fs";
import { renderToString } from "react-dom/server";
import { describe, expect, it } from "vitest";
import type { FeedCard } from "../../api/types";
import { CompleteTheLookView } from "./CompleteTheLook";
import { lookProductTarget, TryOnDialogView } from "./TryOn";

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

const view = (items: FeedCard[], favoriteIds: string[] = []) =>
  renderToString(
    <CompleteTheLookView
      productName="Спідниця міді"
      items={items}
      favoriteIds={new Set(favoriteIds)}
      onLike={noop}
      onTryOn={noop}
      onOpen={noop}
      titleId="look-title"
    />,
  );

describe("«Доповни образ»", () => {
  it("the title and a row of small cards: photo, name, price", () => {
    const html = view([shirt, top]);
    expect(html).toContain(">Доповни образ</h3>");
    expect(html).toContain('aria-label="Що пасує до «Спідниця міді»"');
    expect(html).toContain('src="https://img.example/shirt.jpg"');
    expect(html).toContain("Сорочка біла");
    expect(html).toContain("1500 грн");
    expect(html.match(/<li /g)?.length).toBe(2);
  });

  it("each card: «Приміряти» and ♥ «Сподобалось», pressed when liked", () => {
    const html = view([shirt, top], ["top"]);
    expect(html).toMatch(
      /<button[^>]*aria-label="Приміряти «Сорочка біла» на своєму фото"[^>]*data-look-try-on="shirt"/,
    );
    expect(html).toMatch(
      /aria-label="Сподобалось: «Сорочка біла»" aria-pressed="false"/,
    );
    expect(html).toMatch(
      /aria-label="Сподобалось: «Топ чорний»" aria-pressed="true"/,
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

  it("a card opens over the catalogue, elsewhere the catalogue opens with it", () => {
    expect(lookProductTarget("/", "?brand=gunia", "shirt")).toEqual({
      pathname: "/",
      search: "?brand=gunia&product=shirt",
    });
    expect(lookProductTarget("/categories", "", "shirt")).toEqual({
      pathname: "/categories",
      search: "?product=shirt",
    });
    expect(lookProductTarget("/feed", "?x=1", "shirt")).toEqual({
      pathname: "/",
      search: "?product=shirt",
    });
  });

  it("the row scrolls sideways on a phone", () => {
    const css = readFileSync("src/shared/plus/TryOn.module.css", "utf8");
    const row = css.slice(css.indexOf(".lookRow {"));
    expect(row.slice(0, row.indexOf("}"))).toContain("overflow-x: auto");
  });
});
