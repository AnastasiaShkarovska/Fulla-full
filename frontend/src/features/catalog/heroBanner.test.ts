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

  it("the slide's ground is the photo's own cream; no tint, vignette or shadow over the photo", () => {
    const tokens = readFileSync("src/shared/tokens.css", "utf8");
    expect(tokens).toContain("--hero-hedgehog-bg: #f2e9d8;");
    expect(tokens).toContain("--color-hero-veil: rgb(242 233 216 / 0.1);");
    expect(heroCss).toMatch(
      /\.banner \{[^}]*background-color: var\(--hero-hedgehog-bg\);/,
    );
    expect(heroCss).not.toMatch(/\.banner::before/);
    expect(heroCss).not.toContain("mix-blend-mode");
    // No grey shadow from the block below over the slide's bottom edge.
    expect(tokens).toContain("--shadow-over-hero: none;");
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

describe("hero banner: «Почати свайпати» is the hoodie's blue", () => {
  it("the one cherry (#6b2a33) with white text; #561f28 on hover, flat; the same tokens as «Переглянути»", () => {
    expect(tokens).toContain("--hero-cta-text: #ffffff;");
    expect(tokens).toContain("--hero-cta-radius: 6px;");
    expect(tokens).toContain(
      "--color-hero-button: var(--hero-cta-background);",
    );
    expect(tokens).toContain("--color-hero-button-text: var(--hero-cta-text);");
    expect(tokens).toMatch(
      /--color-hero-button-active: var\(--hero-cta-background-hover\);/,
    );
    expect(tokens).toMatch(
      /--color-hero-button-hover: var\(--hero-cta-background-hover\);/,
    );
    // One cherry for every cherry button and panel; «Почати свайпати» flat, no shadow.
    expect(tokens).toContain("--color-cherry: #6b2a33;");
    expect(tokens).toContain("--color-cherry-hover: #561f28;");
    expect(tokens).toContain("--hero-cta-background: var(--color-cherry);");
    expect(tokens).toContain(
      "--hero-cta-background-hover: var(--color-cherry-hover);",
    );
    expect(tokens).not.toContain("--shadow-hero-button");
    expect(heroCss).toMatch(
      /\.bannerButton \{[^}]*background-color: var\(--color-hero-button\);[^}]*color: var\(--color-hero-button-text\);[^}]*text-transform: uppercase;/,
    );
    expect(heroCss).toMatch(
      /\.banner:hover \.bannerButton \{[^}]*box-shadow: none;[^}]*transform: translateY\(-2px\);/,
    );
    // Radius 6px as «Знайти»; a visible ring on the button when the banner link has the focus.
    expect(heroCss).toMatch(
      /\.bannerButton \{[^}]*border-radius: var\(--hero-cta-radius\);/,
    );
    expect(heroCss).toMatch(
      /\.banner:focus-visible \.bannerButton \{[^}]*outline: var\(--focus-ring-width\) solid var\(--hero-cta-background\);/,
    );
    // The dark and «Для очей» themes keep the same blue (the slide stays light there).
    const themes = readFileSync("src/shared/themes.css", "utf8");
    expect(themes).toContain("--hero-cta-background: var(--color-cherry);");
    expect(themes).toContain(
      "--hero-cta-background-hover: var(--color-cherry-hover);",
    );
    expect(themes).toContain("--hero-cta-text: var(--color-fixed-white);");
  });
});
