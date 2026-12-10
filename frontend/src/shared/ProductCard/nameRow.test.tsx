import { readFileSync } from "node:fs";
import { renderToString } from "react-dom/server";
import { describe, expect, it } from "vitest";
import type { FeedCard } from "../../api/types";
import { nameLength, nameRowStyle } from "./parts";
import { ProductCard } from "./ProductCard";

// The open card (swipe feed, product modal). Front: the brand (and its collection) in small
// capitals above the name, the name across the panel, its size by its length, at most 3 lines.
// Back: the name on the left, the brand in the top right corner; the whole name, never cut.

const longName =
  "Костюм чорного кольору з жакетом з рельєфними швами та фігурною лінією низу і штанами прямими";
const card: FeedCard = {
  id: "row-1",
  name: longName,
  brandName: "Gunia Project",
  collectionName: "Zephyros",
  priceUah: 8680,
  photoUrl: "https://img.example/row-1.jpg",
  productUrl: "https://brand.example/row-1",
  sizes: [{ label: "S", available: true }],
};
const css = readFileSync(
  "src/shared/ProductCard/ProductCard.module.css",
  "utf8",
);
const front = (html: string) => html.slice(0, html.indexOf("_back_"));

describe("the open card's front: brand above the name", () => {
  it("the brand and collection come first, then the name with its length and full title", () => {
    const html = front(
      renderToString(<ProductCard card={card} layout="full" />),
    );
    const brandTop = html.search(/<div class="[^"]*_brandTop_/);
    expect(brandTop).toBeGreaterThan(-1);
    const brand = html.indexOf("Gunia Project", brandTop);
    const collection = html.indexOf("Zephyros", brandTop);
    const name = html.search(/<h2[^>]*_name_/);
    expect(brand).toBeGreaterThan(brandTop);
    expect(collection).toBeGreaterThan(brand);
    expect(name).toBeGreaterThan(collection);
    expect(html).toMatch(
      new RegExp(`<h2[^>]*title="${longName}"[^>]*data-name-length="long"`),
    );
    // The old layout (name left, brand right) is gone from the front.
    expect(html).not.toContain("_headRow_");
    expect(html).not.toContain("_brandBlock_");
  });

  it("nameLength: ≤ 20 short, 21–40 medium, > 40 long", () => {
    expect(nameLength("Сукня льняна")).toBe("short");
    expect(nameLength("a".repeat(20))).toBe("short");
    expect(nameLength("a".repeat(21))).toBe("medium");
    expect(nameLength("a".repeat(40))).toBe("medium");
    expect(nameLength("a".repeat(41))).toBe("long");
    expect(nameLength(longName)).toBe("long");
  });

  it("CSS: 3 lines, words never split, sizes by length; phone ~15% smaller", () => {
    const rule = (sel: string, from = css) => {
      const at = from.indexOf(`${sel} {`);
      expect(at).toBeGreaterThan(-1);
      return from.slice(at, from.indexOf("}", at));
    };
    const name = rule('.card[data-layout="full"] .front .name');
    expect(name).toContain("line-clamp: 3;");
    expect(name).toContain("-webkit-line-clamp: 3;");
    expect(name).toContain("overflow: hidden;");
    expect(name).toContain("overflow-wrap: break-word;");
    expect(name).toContain("word-break: normal;");
    expect(name).toContain("font-weight: 600;");
    expect(name).toContain("line-height: 1.2;");
    // Phone (the narrow card, the default): 26 / 20 / 17px.
    expect(name).toContain("--name-size: 26px;");
    const sel = '.card[data-layout="full"] .front .name[data-name-length=';
    expect(rule(`${sel}"medium"]`)).toContain("--name-size: 20px;");
    expect(rule(`${sel}"long"]`)).toContain("--name-size: 17px;");
    // Wide card: 30 / 24 / 20px.
    const wide = css.slice(
      css.indexOf("@container (min-width: 520px)", css.indexOf(".brandTop {")),
    );
    expect(rule('.card[data-layout="full"] .front .name', wide)).toContain(
      "--name-size: 30px;",
    );
    expect(rule(`${sel}"medium"]`, wide)).toContain("--name-size: 24px;");
    expect(rule(`${sel}"long"]`, wide)).toContain("--name-size: 20px;");
    // The brand: small bold capitals, letter-spacing 3px.
    const brand = rule('.card[data-layout="full"] .front .brand');
    expect(brand).toContain("font-size: 12px;");
    expect(brand).toContain("font-weight: var(--font-weight-bold);");
    expect(brand).toContain("letter-spacing: 3px;");
    expect(css).not.toContain(".headRow");
    expect(css).not.toContain(".brandBlock");
  });
});

describe("the open card's back: name row", () => {
  it("the name first, then the brand block with the collection, its length on the row", () => {
    const html = renderToString(<ProductCard card={card} layout="full" />);
    const at = html.search(/<div class="[^"]*_backColumns_[^"]*"/);
    expect(at).toBeGreaterThan(-1);
    const part = html.slice(at, at + 1500);
    expect(part).toMatch(
      /^<div class="[^"]*" data-layout="full" data-has-text="false" style="--name-chars:93">/,
    );
    expect(part.indexOf(longName)).toBeLessThan(part.indexOf("Gunia Project"));
    expect(part.indexOf("Gunia Project")).toBeLessThan(
      part.indexOf("Zephyros"),
    );
    // The whole name is in the markup: no ellipsis character.
    expect(html).not.toContain("…");
    expect(nameRowStyle("Спідниця-42029")).toEqual({ "--name-chars": 14 });
  });

  it("one grid row: the name minmax(0, 1fr), the brand at most 35% on the right, tops aligned", () => {
    const back = /\n\.back \.backColumns \{([^}]*)\}/.exec(css)?.[1] ?? "";
    expect(back).toContain(
      "grid-template-columns: minmax(0, 1fr) fit-content(35%);",
    );
    expect(back).toMatch(/grid-template-areas:\s*"name brand"/);
    expect(back).toContain("column-gap: var(--space-3);");
    const brand = /\n\.back \.backBrand \{([^}]*)\}/.exec(css)?.[1] ?? "";
    expect(brand).toContain("text-align: right;");
    expect(brand).toContain(
      "margin-top: calc(0.237 * (var(--name-size) - var(--brand-size)));",
    );
    // Never cut: neither the name nor the brand is clamped here.
    const name = /\n\.back \.backName \{([^}]*)\}/.exec(css)?.[1];
    expect(name).toContain("line-clamp: none;");
    expect(name).toContain("font-size: var(--name-size);");
    expect(css).toMatch(
      /\n\.back \.backBrand \.brand \{[^}]*line-clamp: none;/,
    );
  });

  it("a long name down to 22px on a laptop; under 360px the brand goes above the name, on the right", () => {
    const wide = css.slice(css.indexOf("@container (min-width: 520px)"));
    expect(wide).toMatch(/\.back \.backColumns \{\s*--name-min: 22px;/);
    expect(wide).toMatch(
      /\.back \.backBrand \{\s*align-self: flex-end;\s*max-width: 70%;/,
    );
    expect(wide).toMatch(
      /\.backColumns\[data-has-text="true"\] \.backSideCol \{[^}]*border-left:/,
    );
    expect(css).toMatch(/\n\.backRight \{[^}]*margin-top: var\(--space-3\);/);
    const narrow = css.slice(css.indexOf("@media (max-width: 359px)"));
    expect(narrow).toMatch(/grid-template-areas:\s*"brand"\s*"name"/);
    expect(narrow).toMatch(/justify-self: end;/);
  });
});
