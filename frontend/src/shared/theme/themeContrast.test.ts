import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import type { ResolvedTheme } from "./theme";

// «Тема сайту»: every main text / background pair of every theme is ≥ 4.5:1 (WCAG AA). Read on
// the CSS itself (tokens.css = light, themes.css re-points it for dark and «Для очей»): the
// tests run without a browser, so the var() chains are resolved here.
const read = (path: string) =>
  readFileSync(
    decodeURIComponent(new URL(path, import.meta.url).pathname),
    "utf8",
  );
const tokensCss = read("../tokens.css");
const themesCss = read("../themes.css");

const withoutComments = (css: string) => css.replace(/\/\*[\s\S]*?\*\//g, "");

function declarations(body: string): Record<string, string> {
  const out: Record<string, string> = {};
  for (const [, name = "", value = ""] of body.matchAll(
    /(--[\w-]+)\s*:\s*([^;]+);/g,
  )) {
    out[name] = value.trim().replace(/\s+/g, " ");
  }
  return out;
}

/** The first top-level `:root { … }` of tokens.css (the media queries only change sizes). */
function rootTokens(): Record<string, string> {
  const css = withoutComments(tokensCss);
  const start = css.indexOf(":root {");
  const end = css.indexOf("\n}", start);
  return declarations(css.slice(start, end));
}

/** Every block of themes.css whose selector names the theme. */
function themeTokens(theme: ResolvedTheme): Record<string, string> {
  const out: Record<string, string> = {};
  const css = withoutComments(themesCss);
  for (const [, selector = "", body = ""] of css.matchAll(
    /([^{}]+)\{([^{}]*)\}/g,
  )) {
    if (selector.includes(`[data-theme="${theme}"]`)) {
      Object.assign(out, declarations(body));
    }
  }
  return out;
}

function palette(theme: ResolvedTheme): Record<string, string> {
  return theme === "light"
    ? rootTokens()
    : { ...rootTokens(), ...themeTokens(theme) };
}

/** The token's final #rrggbb (following var()), or throws for anything else. */
function hex(tokens: Record<string, string>, name: string, depth = 0): string {
  const value = tokens[name];
  if (value === undefined) throw new Error(`${name} is not defined`);
  const ref = /^var\((--[\w-]+)\)$/.exec(value)?.[1];
  if (ref !== undefined && depth < 20) return hex(tokens, ref, depth + 1);
  if (/^#[0-9a-f]{6}$/i.test(value)) return value.toLowerCase();
  throw new Error(`${name} = ${value}: not a plain colour`);
}

function luminance(color: string): number {
  const channel = (i: number) => {
    const c = parseInt(color.slice(i, i + 2), 16) / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * channel(1) + 0.7152 * channel(3) + 0.0722 * channel(5);
}

function contrast(a: string, b: string): number {
  const [la, lb] = [luminance(a), luminance(b)];
  return (Math.max(la, lb) + 0.05) / (Math.min(la, lb) + 0.05);
}

/** [text, background]: the pairs the pages are made of. */
const PAIRS: Array<[string, string]> = [
  ["--color-text", "--color-bg"],
  ["--color-text", "--color-surface"],
  ["--color-text", "--color-surface-2"],
  ["--color-text-muted", "--color-bg"],
  ["--color-text-muted", "--color-surface"],
  ["--color-accent-text", "--color-accent"],
  ["--color-header-text", "--color-header-bg"],
  ["--color-header-highlight", "--color-header-bg"],
  ["--color-on-primary", "--color-primary"],
  ["--color-on-sale", "--color-sale"],
  ["--color-sale", "--color-surface"],
  ["--color-on-danger", "--color-danger"],
  ["--color-on-gold", "--color-gold"],
  // The header: dark ☰ and the logo's ring on its brightest gold; «Знайти» dark on gold and on
  // its hover.
  ["--header-on-gold", "--header-gold"],
  ["--header-find-text", "--header-find-background"],
  ["--header-find-text", "--header-find-background-hover"],
  ["--color-gold-text", "--color-surface"],
  ["--color-gold-text-deep", "--color-cream"],
  // «Приміряти», FULLA+ and the swipe tile: white text on the dark olive in light.
  ["--color-white", "--color-olive-dark"],
  ["--color-olive-dark", "--color-surface"],
  ["--color-on-auth-accent", "--color-auth-accent"],
  ["--color-on-low-stock", "--color-low-stock"],
  ["--color-error", "--color-surface"],
  ["--color-success", "--color-surface"],
  ["--color-cart-added", "--color-surface"],
  // Sage: «Знайти» (white on it) and «✓ Товар додано до кошика» (as text).
  ["--color-on-sage", "--color-sage"],
  ["--color-on-sage", "--color-sage-hover"],
  ["--color-sage-text", "--color-surface"],
  ["--color-text", "--color-cream"],
  // The buyer pages' warm milky background (layout--buyer).
  ["--color-text", "--color-page-buyer"],
  ["--color-text-muted", "--color-page-buyer"],
  ["--hero-cta-text", "--color-cherry"],
  ["--hero-cta-text", "--color-cherry-hover"],
  // «Сподобалось»: black in light, the accent in dark and «Для очей».
  ["--color-on-like", "--color-like"],
  // The discount chip (shared/cart/Discounts) and its sum.
  ["--color-white", "--color-discount"],
  ["--color-discount", "--color-surface"],
  ["--color-search-accent-text", "--color-surface"],
  // FULLA+ in the side menu (☰).
  ["--color-olive-dark", "--color-beige"],
  ["--color-text", "--color-beige"],
];

const THEMES: ResolvedTheme[] = ["light", "dark", "eye"];

describe("contrast of the themes", () => {
  it("computes WCAG contrast (black on white = 21:1)", () => {
    expect(contrast("#000000", "#ffffff")).toBeCloseTo(21, 5);
    expect(contrast("#777777", "#777777")).toBeCloseTo(1, 5);
  });

  for (const theme of THEMES) {
    it(`${theme}: every main pair is ≥ 4.5:1`, () => {
      const tokens = palette(theme);
      const failing = PAIRS.map(([fg, bg]) => ({
        pair: `${fg} on ${bg}`,
        ratio: contrast(hex(tokens, fg), hex(tokens, bg)),
      })).filter(({ ratio }) => ratio < 4.5);
      expect(failing).toEqual([]);
    });
  }

  // The chosen «Тема сайту» is only a frame (no fill): ≥ 3:1 on the paper (WCAG 1.4.11).
  for (const theme of THEMES) {
    it(`${theme}: the chosen theme's frame is ≥ 3:1 on the surface`, () => {
      const tokens = palette(theme);
      expect(
        contrast(
          hex(tokens, "--color-choice-ring"),
          hex(tokens, "--color-white"),
        ),
      ).toBeGreaterThanOrEqual(3);
    });
  }

  it("dark and «Для очей» use the agreed colours", () => {
    const dark = palette("dark");
    expect(hex(dark, "--color-bg")).toBe("#141414");
    expect(hex(dark, "--color-surface")).toBe("#1e1e1e");
    expect(hex(dark, "--color-surface-2")).toBe("#262626");
    expect(hex(dark, "--color-text")).toBe("#e8e6e1");
    expect(hex(dark, "--color-text-muted")).toBe("#a8a49b");
    expect(hex(dark, "--color-border")).toBe("#333333");
    expect(hex(dark, "--color-header-background")).toBe("#121110");
    expect(hex(dark, "--color-accent")).toBe("#c9b27a");
    expect(hex(dark, "--color-accent-text")).toBe("#141414");
    expect(hex(dark, "--color-sale")).toBe("#e5626a");
    expect(hex(dark, "--color-like")).toBe("#c9b27a");

    const eye = palette("eye");
    expect(hex(eye, "--color-bg")).toBe("#efe6d2");
    expect(hex(eye, "--color-surface")).toBe("#f7f0e1");
    expect(hex(eye, "--color-surface-2")).toBe("#ede3cc");
    expect(hex(eye, "--color-text")).toBe("#3b3226");
    expect(hex(eye, "--color-text-muted")).toBe("#6e604b");
    expect(hex(eye, "--color-border")).toBe("#dccfb3");
    expect(hex(eye, "--color-header-background")).toBe("#3a3428");
    expect(hex(eye, "--color-on-header")).toBe("#efe2c4");
    expect(hex(eye, "--color-accent")).toBe("#5b5a3e");
    expect(hex(eye, "--color-accent-text")).toBe("#f7f0e1");
    expect(hex(eye, "--color-sale")).toBe("#a3242c");
  });

  it("the header: an even fade from the gold of FULLA+ on the left to near black", () => {
    const light = palette("light");
    expect(light["--header-gold"]).toBe("var(--color-gold)");
    expect(hex(light, "--header-gold")).toBe("#c9a44c");
    expect(hex(light, "--header-gold-2")).toBe("#9c7f38");
    expect(hex(light, "--header-gold-3")).toBe("#5c4920");
    expect(hex(light, "--header-dark-2")).toBe("#241e14");
    expect(hex(light, "--header-bg-base")).toBe("#121110");
    expect(light["--header-bg"]).toBe(
      "linear-gradient( 90deg, var(--header-gold) 0%, var(--header-gold-2) 14%, var(--header-gold-3) 34%, var(--header-dark-2) 58%, var(--header-bg-base) 78% )",
    );
    expect(light["--header-gradient"]).toBe("var(--header-bg)");
    expect(tokensCss).not.toContain("radial-gradient(");
    // The dark theme: the same header.
    const dark = palette("dark");
    expect(dark["--header-gradient"]).toBe("var(--header-bg)");
    expect(hex(dark, "--header-on-gold")).toBe("#1d1d1b");
    expect(hex(light, "--header-find-background")).toBe("#c9a44c");
    expect(hex(light, "--header-find-background-hover")).toBe("#b08d3c");
    expect(hex(light, "--header-find-text")).toBe("#1d1d1b");
  });

  it("light stays the current colours", () => {
    const light = palette("light");
    expect(hex(light, "--color-bg")).toBe("#fafaf8");
    expect(hex(light, "--color-surface")).toBe("#ffffff");
    expect(hex(light, "--color-text")).toBe("#0d0d0d");
    expect(hex(light, "--color-header-bg")).toBe("#121110");
    expect(themesCss).not.toMatch(/\[data-theme="light"\]/);
  });

  it("dark is a dark colour scheme, «Для очей» a light one", () => {
    const css = withoutComments(themesCss);
    expect(css).toMatch(/\[data-theme="dark"\] \{\s*color-scheme: dark;/);
    expect(css).toMatch(/\[data-theme="eye"\] \{\s*color-scheme: light;/);
  });

  it("photos and logos are never filtered or inverted by a theme", () => {
    // No `filter:` / `backdrop-filter:` property and no invert(); the filter panel's own
    // tokens (--filters-*) are colours, not filters.
    const css = withoutComments(themesCss).replace(/--filters-[a-z-]+/g, "");
    expect(css).not.toMatch(/filter|invert/);
  });

  it("the cross-fade is off with reduced motion", () => {
    expect(themesCss).toMatch(
      /@media \(prefers-reduced-motion: no-preference\) \{\s*html\.theme-changing/,
    );
    expect(hex(palette("light"), "--color-fixed-white")).toBe("#ffffff");
    expect(rootTokens()["--theme-transition"]).toBe("200ms ease");
  });
});
