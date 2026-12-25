import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { layoutClassName } from "../../shared/Layout";

// The look of the buyer's cabinet (/account and its pages), checked on the CSS: the tests
// run without a browser.
const read = (path: string) =>
  readFileSync(
    decodeURIComponent(new URL(path, import.meta.url).pathname),
    "utf8",
  );
const tokens = read("../../shared/tokens.css");
const indexCss = read("../../index.css");
const accountCss = read("./AccountPage.module.css");
const formsCss = read("./ProfileForms.module.css");
const styleCss = read("./StylePage.module.css");
const wardrobeCss = read("./HedgehogWardrobePage.module.css");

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

describe("buyer's cabinet: the site's soft white, not the brand cabinet's cream", () => {
  it("no layout--cabinet on /account; the page colour is the buyer pages'", () => {
    expect(layoutClassName("/account", true)).not.toContain("layout--cabinet");
    expect(rule(indexCss, ".layout--buyer")).toMatch(
      /background-color:\s*var\(--color-page-buyer\);/,
    );
    // The brand cabinet keeps its cream, on its own element only.
    expect(token("color-cream")).toBe("#faf6ec");
    expect(rule(indexCss, ".layout--cabinet")).toMatch(
      /background-color:\s*var\(--color-cream\);/,
    );
    expect(indexCss).not.toMatch(/body:has|:root:has|html:has/);
  });

  it("white cards with the catalogue's thin line and radius", () => {
    const card = rule(accountCss, ".favorites");
    expect(card).toMatch(
      /background-color:\s*var\(--account-card-background\);/,
    );
    expect(card).toMatch(
      /border:\s*var\(--border-width\) solid var\(--account-card-border\);/,
    );
    expect(tokens).toMatch(
      /--account-card-border:\s*var\(--color-catalog-line\);/,
    );
    expect(tokens).toMatch(/--account-card-radius:\s*var\(--radius-lg\);/);
  });

  it("the section captions: small capitals, 0.06em, muted; the actions dark green", () => {
    const title = rule(accountCss, ".favoritesTitle");
    expect(title).toMatch(/font-size:\s*var\(--font-size-xs\);/);
    expect(title).toMatch(/letter-spacing:\s*0\.06em;/);
    expect(title).toMatch(/text-transform:\s*uppercase;/);
    expect(tokens).toMatch(
      /--account-heading-color:\s*var\(--catalog-muted\);/,
    );
    expect(tokens).toMatch(
      /--account-link-color:\s*var\(--color-olive-dark\);/,
    );
  });

  it("no gold and no cream in the cabinet's styles: gold is only the FULLA+ tokens", () => {
    for (const css of [accountCss, formsCss, styleCss, wardrobeCss]) {
      expect(css).not.toMatch(/--color-gold|--color-cream|goldButton/);
    }
    expect(tokens).toMatch(/--account-plus-text:\s*var\(--color-gold-text\);/);
    // …used by the pill and the FULLA+ card only.
    const users = [
      ...accountCss.matchAll(/([^{}]+)\{[^{}]*--account-plus-[^{}]*\}/g),
    ].map((m) => m[1]!.replace(/\/\*[\s\S]*?\*\//g, "").trim());
    expect(users.length).toBeGreaterThan(0);
    for (const selector of users) expect(selector).toMatch(/\.plus[A-Z]/);
  });

  it("the texts are readable (WCAG AA): gold on white, white and gold on the FULLA+ card", () => {
    const dark = token("account-plus-active-background");
    expect(
      contrast(token("color-gold-text"), token("color-white")),
    ).toBeGreaterThanOrEqual(4.5);
    for (const name of [
      "account-plus-active-text",
      "account-plus-active-title",
    ]) {
      expect(contrast(token(name), dark)).toBeGreaterThanOrEqual(4.5);
    }
  });
});
