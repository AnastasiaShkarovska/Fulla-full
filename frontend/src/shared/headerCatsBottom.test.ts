import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const css = readFileSync("src/shared/BuyerHeader.module.css", "utf8");
const tablet = css.slice(css.indexOf("@media (min-width: 768px) {"));

describe("«Категорії | Фільтри» at the bottom of the black header", () => {
  it("from --bp-tablet: aligned to the bottom, 14px from the underline to the header's edge", () => {
    expect(tablet).toMatch(
      /\.cats \{[^}]*--header-cats-bottom: 14px;[^}]*align-self: end;[^}]*margin-bottom: calc\(\s*var\(--header-cats-bottom\) - var\(--space-1\) - var\(--space-2\)\s*\);/,
    );
  });

  it("the folded bar: «Фільтри» pressed to the bottom too", () => {
    expect(tablet).toMatch(/\.barFilters \{[^}]*align-self: end;/);
  });

  it("phones keep the old layout: the base .cats is still centred", () => {
    const base = /\n\.cats \{([^}]*)\}/.exec(css)?.[1] ?? "";
    expect(base).not.toContain("align-self");
  });
});
