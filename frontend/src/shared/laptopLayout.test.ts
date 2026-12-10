import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

// Laptop screens (1280×800 … 1920×1080): rules that keep pages whole on them.
function css(path: string): string {
  return readFileSync(
    decodeURIComponent(new URL(path, import.meta.url).pathname),
    "utf8",
  );
}

describe("laptop layout", () => {
  it("the open card's panel never squeezes the name away on a low screen", () => {
    const card = css("./ProductCard/ProductCard.module.css");
    expect(card).toMatch(
      /\.card\[data-layout="full"\] \.front \.info > \* \{\s*flex-shrink: 0;\s*\}/,
    );
  });

  it("«Для кого» has its own row in the new product form, under «Категорія»", () => {
    const form = css("../features/cabinet-products/NewProductForm.module.css");
    expect(form).toMatch(
      /\.categoryField \+ \.categoryField \{[^}]*grid-area: 3 \/ 1/,
    );
    expect(form).toMatch(/\.urlField \{\s*grid-area: 4 \/ 1/);
  });
});
