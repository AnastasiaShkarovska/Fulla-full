import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const css = readFileSync("src/shared/BuyerHeader.module.css", "utf8");
const tablet = css.slice(css.indexOf("@media (min-width: 768px) {"));

describe("☰ / «Каталог» in the header", () => {
  it("level with the logo on a tablet; on a laptop under the top-left logo, level with the search", () => {
    // Centred in their row: no rule pressing them to the header's bottom.
    expect(tablet).not.toMatch(/\.cats \{[^}]*align-self: end;/);
    expect(css).toMatch(/"cats logo shop"/);
    expect(css).toMatch(/"menu logo cats \. search \. prefs"/);
  });

  it("no «Фільтри» in the header any more: the pages show their own row of chips", () => {
    expect(css).not.toContain(".barFilters");
    expect(css).not.toMatch(/\.cats > :nth-child\(n \+ 3\)/);
  });

  it("the search column took the room: --header-search-width at most on a laptop", () => {
    expect(css).toMatch(
      /grid-template-columns:\s*auto auto auto minmax\(0, 1fr\)\s*minmax\(0, var\(--header-search-width\)\) minmax\(0, 1fr\)/,
    );
    const tokens = readFileSync("src/shared/tokens.css", "utf8");
    expect(tokens).toContain("--header-search-width: 960px;");
    expect(tokens).toContain("--header-search-height: 54px;");
    // «КАТАЛОГ» as high as the field: 24 + 2 × 13.5 + 2 × 1.5 = 54.
    expect(tokens).toContain("--header-catalog-padding-block: 13.5px;");
    expect(css).not.toContain("680px");
  });

  it("phones keep the old layout: the base .cats is still centred", () => {
    const base = /\n\.cats \{([^}]*)\}/.exec(css)?.[1] ?? "";
    expect(base).not.toContain("align-self");
  });
});
