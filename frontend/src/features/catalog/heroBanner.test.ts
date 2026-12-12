import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const css = readFileSync("src/features/catalog/CatalogPage.module.css", "utf8");
const tokens = readFileSync("src/shared/tokens.css", "utf8");
const banner = readFileSync("src/features/catalog/HeroBanner.tsx", "utf8");

/** The CSS of the hero: from the banner section to the brand page header. */
const heroCss = css.slice(
  css.indexOf("/* ---------- Banner:"),
  css.indexOf("/* ---------- Brand page header"),
);

describe("hero banner: a sharp hedgehog", () => {
  it("no blur on the photo, its wrappers or the scroll fade (the blur is in the image)", () => {
    expect(heroCss).not.toMatch(/filter\s*:/);
    expect(banner).not.toMatch(/blur/i);
  });

  it("the veil over the photo is at most 0.1 opaque", () => {
    const veil = /\.banner::after \{([^}]*)\}/.exec(heroCss)?.[1] ?? "";
    // The veil's colour is the token --color-hero-veil (tokens.css).
    expect(veil).toContain("var(--color-hero-veil)");
    const token =
      /--color-hero-veil: ([^;]+);/.exec(
        readFileSync("src/shared/tokens.css", "utf8"),
      )?.[1] ?? "";
    const alphas = [...token.matchAll(/rgb\([^/]*\/\s*([\d.]+)\)/g)].map((m) =>
      Number(m[1]),
    );
    expect(alphas.length).toBeGreaterThan(0);
    for (const alpha of alphas) expect(alpha).toBeLessThanOrEqual(0.1);
  });
});

describe("hero banner: «Почати свайпати» is gold", () => {
  it("the site's gold with #111111 text; #B08F45 on hover with a neutral shadow", () => {
    expect(tokens).toContain("--color-gold: #c9a44c;");
    expect(tokens).toContain("--color-hero-button: var(--color-gold);");
    expect(tokens).toContain("--color-hero-button-text: #111111;");
    expect(tokens).toContain("--color-hero-button-active: #b08f45;");
    expect(tokens).toContain("--color-hero-button-hover: #b08f45;");
    expect(tokens).toContain(
      "--shadow-hero-button: 0 8px 20px rgba(0, 0, 0, 0.25);",
    );
    expect(heroCss).toMatch(
      /\.bannerButton \{[^}]*background-color: var\(--color-hero-button\);[^}]*color: var\(--color-hero-button-text\);[^}]*text-transform: uppercase;/,
    );
    expect(heroCss).toMatch(
      /\.banner:hover \.bannerButton \{[^}]*box-shadow: var\(--shadow-hero-button\);[^}]*transform: translateY\(-2px\);/,
    );
  });
});
