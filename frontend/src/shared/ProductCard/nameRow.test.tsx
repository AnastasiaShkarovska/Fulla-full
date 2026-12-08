import { readFileSync } from "node:fs";
import { renderToString } from "react-dom/server";
import { describe, expect, it } from "vitest";
import type { FeedCard } from "../../api/types";
import { nameRowStyle } from "./parts";
import { ProductCard } from "./ProductCard";

// The open card (swipe feed, product modal), front and back: the name on the left, the brand
// with its collection in the top right corner on the line of the name's first row — however
// long the name. A long name gets smaller, never cut.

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

describe("the open card's name row", () => {
  it("front and back: the name first, then the brand block with the collection, its length on the row", () => {
    const html = renderToString(<ProductCard card={card} layout="full" />);
    for (const row of ["_headRow_", "_backColumns_"]) {
      const at = html.search(new RegExp(`<div class="[^"]*${row}[^"]*"`));
      expect(at).toBeGreaterThan(-1);
      const part = html.slice(at, at + 1500);
      expect(part).toMatch(
        /^<div class="[^"]*"( data-layout="full" data-has-text="false")? style="--name-chars:93">/,
      );
      expect(part.indexOf(longName)).toBeLessThan(
        part.indexOf("Gunia Project"),
      );
      expect(part.indexOf("Gunia Project")).toBeLessThan(
        part.indexOf("Zephyros"),
      );
    }
    // The whole name is there: no ellipsis.
    expect(html).not.toContain("…");
    expect(nameRowStyle("Спідниця-42029")).toEqual({ "--name-chars": 14 });
  });

  it("one grid row: the name minmax(0, 1fr), the brand at most 35% on the right, tops aligned", () => {
    const row = /\n\.headRow \{([^}]*)\}/.exec(css)?.[1] ?? "";
    expect(row).toContain("display: grid;");
    expect(row).toContain(
      "grid-template-columns: minmax(0, 1fr) fit-content(35%);",
    );
    expect(row).toContain("column-gap: var(--space-3);");
    expect(row).toContain("align-items: start;");
    expect(row).toContain("10.8cqi");
    // The back: the same row in its own grid, the brand in the top right corner.
    const back = /\n\.back \.backColumns \{([^}]*)\}/.exec(css)?.[1] ?? "";
    expect(back).toContain(
      "grid-template-columns: minmax(0, 1fr) fit-content(35%);",
    );
    expect(back).toMatch(/grid-template-areas:\s*"name brand"/);
    expect(back).toContain("column-gap: var(--space-3);");
    const brand =
      /\n\.brandBlock,\n\.back \.backBrand \{([^}]*)\}/.exec(css)?.[1] ?? "";
    expect(brand).toContain("text-align: right;");
    expect(brand).toContain(
      "margin-top: calc(0.237 * (var(--name-size) - var(--brand-size)));",
    );
    // Never cut: neither the name nor the brand is clamped to two lines here.
    const name =
      /\n\.card\[data-layout="full"\] \.front \.name,\n\.back \.backName \{([^}]*)\}/.exec(
        css,
      )?.[1];
    expect(name).toContain("line-clamp: none;");
    expect(name).toContain("font-size: var(--name-size);");
    expect(css).toMatch(
      /\.headRow \.brand,\n\.back \.backBrand \.brand \{[^}]*line-clamp: none;/,
    );
  });

  it("a long name down to 22px on a laptop; under 360px the brand goes above the name, on the right", () => {
    const wide = css.slice(css.indexOf("@container (min-width: 520px)"));
    expect(wide).toMatch(/\.headRow \{[^}]*--name-min: 22px;/);
    expect(wide).toMatch(/\.back \.backColumns \{\s*--name-min: 22px;/);
    // The back's brand: the card's top right corner, at most 35% of the card (70% of its
    // column), «Матеріал» / «Опис» under it behind the vertical line.
    expect(wide).toMatch(
      /\.back \.backBrand \{\s*align-self: flex-end;\s*max-width: 70%;/,
    );
    expect(wide).toMatch(
      /\.backColumns\[data-has-text="true"\] \.backSideCol \{[^}]*border-left:/,
    );
    expect(css).toMatch(/\n\.backRight \{[^}]*margin-top: var\(--space-3\);/);
    const narrow = css.slice(css.indexOf("@media (max-width: 359px)"));
    expect(narrow).toMatch(/grid-template-areas:\s*"brand"\s*"name";/);
    expect(narrow).toMatch(/justify-self: end;/);
  });
});
