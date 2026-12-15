import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

// The warm theme of the buyer's cabinet (/account and its pages), checked on the CSS: the tests
// run without a browser.
const read = (path: string) =>
  readFileSync(
    decodeURIComponent(new URL(path, import.meta.url).pathname),
    "utf8",
  );
const tokens = read("../../shared/tokens.css");
const indexCss = read("../../index.css");
const accountCss = read("./AccountPage.module.css");
const profileCss = read("./BuyerProfilePage.module.css");

function rule(css: string, selector: string): string {
  const escaped = selector.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  return (
    new RegExp(`(?:^|\\n)${escaped}\\s*\\{([^}]*)\\}`).exec(css)?.[1] ?? ""
  );
}

const token = (name: string) =>
  new RegExp(`--${name}:\\s*(#[0-9a-f]{6});`).exec(tokens)?.[1] ?? "";

/** WCAG contrast of two #rrggbb colours. */
function contrast(a: string, b: string): number {
  const lum = (hex: string) => {
    const [r, g, bl] = [1, 3, 5].map((i) => {
      const c = parseInt(hex.slice(i, i + 2), 16) / 255;
      return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
    });
    return 0.2126 * r! + 0.7152 * g! + 0.0722 * bl!;
  };
  const [hi, lo] = [lum(a), lum(b)].sort((x, y) => y - x);
  return (hi! + 0.05) / (lo! + 0.05);
}

describe("buyer's cabinet: warm milky background", () => {
  it("only on the cabinets' layout; the other pages keep --color-background", () => {
    expect(token("color-cream")).toBe("#faf6ec");
    const cabinet = rule(indexCss, ".layout--cabinet");
    expect(cabinet).toMatch(/background-color:\s*var\(--color-cream\);/);
    // It fills the window on its own, so body needs no cabinet colour.
    expect(cabinet).toMatch(/min-height:\s*100dvh;/);
    // Never on body or :root: a client-side navigation away must not keep it.
    expect(indexCss).not.toMatch(/body:has|:root:has|html:has/);
    // (shared/cabinetStyles.test.ts: .layout--cabinet is the only rule with it.)
    // The page background of every other page is unchanged.
    expect(indexCss).toMatch(
      /\nbody \{\s*margin: 0;\s*background-color: var\(--color-background\);/,
    );
  });

  it("the white cards keep their fill and get a thin warm frame (/account, /account/hedgehog, /account/profile)", () => {
    const card = rule(accountCss, ".card");
    expect(card).toMatch(/background-color:\s*var\(--color-surface\);/);
    expect(card).toMatch(
      /border:\s*var\(--border-width\) solid var\(--color-cream-border\);/,
    );
    expect(rule(profileCss, ".cards > section")).toMatch(
      /border-color:\s*var\(--color-cream-border\);/,
    );
  });

  it("texts stay readable on the milky background (WCAG AA)", () => {
    const cream = token("color-cream");
    expect(contrast(token("color-black"), cream)).toBeGreaterThanOrEqual(4.5);
    expect(contrast(token("color-gray-text"), cream)).toBeGreaterThanOrEqual(
      4.5,
    );
  });
});

describe("«Вийти»: light gold on hover and focus", () => {
  it("black outline at rest; deep gold text and frame on a very light gold fill", () => {
    expect(
      rule(accountCss, ".secondary,\n.secondary:hover:not(:disabled)"),
    ).toMatch(/border:\s*var\(--border-width\) solid var\(--color-black\);/);
    const active = rule(
      accountCss,
      ".secondary:hover:not(:disabled),\n.secondary:focus-visible:not(:disabled)",
    );
    expect(active).toMatch(/border-color:\s*var\(--color-gold-text-deep\);/);
    expect(active).toMatch(/background-color:\s*var\(--color-gold-tint\);/);
    expect(active).toMatch(/color:\s*var\(--color-gold-text-deep\);/);
    expect(accountCss).not.toMatch(/\.secondary[^{]*\{[^}]*--color-green/);
  });

  it("a visible gold focus ring", () => {
    expect(rule(accountCss, ".secondary:focus-visible")).toMatch(
      /outline:\s*var\(--focus-ring-width\) solid var\(--color-gold-text-deep\);/,
    );
  });

  it("the gold text passes WCAG AA on the fill and on white", () => {
    expect(token("color-gold-tint")).toBe("#f7edd3");
    const deep = token("color-gold-text-deep");
    expect(contrast(deep, token("color-gold-tint"))).toBeGreaterThanOrEqual(
      4.5,
    );
    expect(contrast(deep, token("color-white"))).toBeGreaterThanOrEqual(4.5);
  });
});

describe("block titles «Особисті дані» and «Вподобане»", () => {
  it("in the gold of «Мій кабінет», weight unchanged", () => {
    const title = rule(accountCss, ".favoritesTitle");
    expect(title).toMatch(/color:\s*var\(--account-heading-color\);/);
    expect(title).toMatch(/font-weight:\s*var\(--font-weight-semibold\);/);
    expect(rule(accountCss, ".pageHeading")).toMatch(
      /color:\s*var\(--account-heading-color\);/,
    );
    // The token is the gold of «Мій кабінет», so the themes recolour it with the palette.
    expect(tokens).toMatch(
      /--account-heading-color:\s*var\(--color-gold-text\);/,
    );
  });
});
