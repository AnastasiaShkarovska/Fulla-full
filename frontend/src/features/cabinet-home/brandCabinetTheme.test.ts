import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { layoutClassName } from "../../shared/Layout";

// The brand cabinet (/brand…) in the buyer cabinet's look (features/account/accountTheme.test.ts):
// the same cream page, white blocks with the warm frame, the same gold tokens and gold button.
// Checked on the CSS: the tests run without a browser.
const read = (path: string) =>
  readFileSync(
    decodeURIComponent(new URL(path, import.meta.url).pathname),
    "utf8",
  );
const tokens = read("../../shared/tokens.css");
const indexCss = read("../../index.css");
const cabinetCss: Record<string, string> = {
  "cabinet-home/BrandHomePage.module.css": read("./BrandHomePage.module.css"),
  "cabinet-profile/BrandProfilePage.module.css": read(
    "../cabinet-profile/BrandProfilePage.module.css",
  ),
  "cabinet-products/BrandProductsPage.module.css": read(
    "../cabinet-products/BrandProductsPage.module.css",
  ),
  "cabinet-products/NewProductForm.module.css": read(
    "../cabinet-products/NewProductForm.module.css",
  ),
  "cabinet-products/AddProductEntry.module.css": read(
    "../cabinet-products/AddProductEntry.module.css",
  ),
  "cabinet-import/SyncNow.module.css": read(
    "../cabinet-import/SyncNow.module.css",
  ),
  "cabinet-import/SiteImportCard.module.css": read(
    "../cabinet-import/SiteImportCard.module.css",
  ),
  "cabinet-import/CsvImportCard.module.css": read(
    "../cabinet-import/CsvImportCard.module.css",
  ),
};

function rule(css: string, selector: string): string {
  const escaped = selector.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  return (
    new RegExp(`(?:^|\\n)\\s*${escaped}\\s*\\{([^}]*)\\}`).exec(css)?.[1] ?? ""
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

const GREEN_OR_OLIVE =
  /--color-(green|olive|auth-accent|on-auth-accent|success|accent)\b/;

describe("brand cabinet: the buyer cabinet's theme, from the same place", () => {
  it("every /brand page gets the shared cabinet class (cream page) and the brand accent class", () => {
    for (const path of ["/brand", "/brand/profile", "/brand/products/new"]) {
      const classes = layoutClassName(path, true).split(" ");
      expect(classes).toContain("layout--cabinet");
      expect(classes).toContain("layout--brand");
    }
    // The cream page is the one rule of both cabinets (no second colour for the brand).
    expect(rule(indexCss, ".layout--cabinet")).toMatch(
      /background-color:\s*var\(--color-cream\);/,
    );
    expect(indexCss).not.toMatch(/\.layout--brand[^{]*\{[^}]*background/);
  });

  it("no green or olive is left in the brand cabinet's styles", () => {
    for (const [file, css] of Object.entries(cabinetCss)) {
      expect({ file, match: GREEN_OR_OLIVE.exec(css)?.[0] }).toEqual({
        file,
        match: undefined,
      });
      // Only tokens: no raw colours in the modules.
      expect({ file, raw: /#[0-9a-f]{3,6}\b/i.test(css) }).toEqual({
        file,
        raw: false,
      });
    }
    const bar = [
      ".layout-header",
      ".layout-nav a:hover",
      '.layout-nav a[aria-current="page"]',
      ".layout-nav .layout-logout:hover:not(:disabled),\n.layout-nav .layout-logout:focus-visible:not(:disabled)",
    ].map((selector) => rule(indexCss, selector));
    for (const body of bar) {
      expect(body).not.toBe("");
      expect(body).not.toMatch(GREEN_OR_OLIVE);
    }
  });

  it("the white blocks get the warm frame of /account", () => {
    const frame =
      /border:\s*var\(--border-width\) solid var\(--color-cream-border\);/;
    const blocks: [string, string][] = [
      ["cabinet-home/BrandHomePage.module.css", ".profile"],
      ["cabinet-home/BrandHomePage.module.css", ".products"],
      ["cabinet-profile/BrandProfilePage.module.css", ".card"],
      ["cabinet-products/NewProductForm.module.css", ".form"],
      ["cabinet-products/BrandProductsPage.module.css", ".consentHint"],
      ["cabinet-import/SiteImportCard.module.css", ".card"],
      ["cabinet-import/CsvImportCard.module.css", ".card"],
    ];
    for (const [file, selector] of blocks) {
      const body = rule(cabinetCss[file]!, selector);
      expect({ file, selector, frame: frame.test(body) }).toEqual({
        file,
        selector,
        frame: true,
      });
      expect(body).toMatch(/background-color:\s*var\(--color-surface\);/);
    }
    // The cabinet's bar is the buyer header's black (shared/cabinetHeader.test.tsx).
    expect(rule(indexCss, ".layout-header")).toMatch(
      /background-color:\s*var\(--color-header-background\);/,
    );
  });

  it("the main buttons are the shared gold button, not a copy of it", () => {
    const gold =
      /composes:\s*gold from "\.\.\/\.\.\/shared\/goldButton\.module\.css";/;
    expect(
      rule(cabinetCss["cabinet-home/BrandHomePage.module.css"]!, ".addProduct"),
    ).toMatch(gold);
    expect(
      rule(cabinetCss["cabinet-import/SyncNow.module.css"]!, ".button"),
    ).toMatch(gold);
    expect(
      rule(
        cabinetCss["cabinet-products/AddProductEntry.module.css"]!,
        ".filled",
      ),
    ).toMatch(gold);
    expect(
      rule(cabinetCss["cabinet-import/CsvImportCard.module.css"]!, ".upload"),
    ).toMatch(gold);
    // «Зберегти профіль», like «Зберегти» on /account/profile; gold also while saving.
    const profile = cabinetCss["cabinet-profile/BrandProfilePage.module.css"]!;
    expect(rule(profile, ".submit")).toMatch(gold);
    expect(rule(profile, ".submit:disabled")).toMatch(
      /background-color:\s*var\(--color-gold\);/,
    );
  });

  it("active menu item, links, focus rings and selected controls are gold", () => {
    // On the black bar the light gold (8.2:1), not the deep gold of the cream pages.
    expect(rule(indexCss, '.layout-nav a[aria-current="page"]')).toMatch(
      /color:\s*var\(--color-gold\);/,
    );
    expect(rule(indexCss, ":where(.layout--brand) :focus-visible")).toMatch(
      /outline-color:\s*var\(--color-gold-text-deep\);/,
    );
    expect(rule(indexCss, ":where(.layout--brand) a")).toMatch(
      /text-decoration-color:\s*var\(--color-gold-text\);/,
    );
    expect(
      rule(
        indexCss,
        ":where(.layout--brand) :is(input, select, textarea):focus",
      ),
    ).toMatch(/border-color:\s*var\(--color-gold-text\);/);
    const products =
      cabinetCss["cabinet-products/BrandProductsPage.module.css"]!;
    expect(rule(products, 'input[type="checkbox"].selector:checked')).toMatch(
      /background-color:\s*var\(--color-gold\);/,
    );
    expect(rule(products, ".statusPUBLISHED")).toMatch(
      /color:\s*var\(--color-gold-text-deep\);/,
    );
    expect(
      rule(
        cabinetCss["cabinet-profile/BrandProfilePage.module.css"]!,
        ".cityPill,\n.cityPill:hover:not(:disabled)",
      ),
    ).toMatch(/color:\s*var\(--color-on-gold\);/);
    // The consent box: gold when ticked, also when ticked and locked (not the browser's gray).
    expect(
      rule(
        cabinetCss["cabinet-profile/BrandProfilePage.module.css"]!,
        '.consent input[type="checkbox"]:checked,\n.consent input[type="checkbox"]:checked:disabled',
      ),
    ).toMatch(/background-color:\s*var\(--color-gold\);/);
  });

  it("errors stay red: no error rule uses gold, and invalid fields keep the red frame", () => {
    for (const [file, css] of Object.entries(cabinetCss)) {
      for (const match of css.matchAll(/([^{}]*)\{([^}]*)\}/g)) {
        // The selector is the last line before «{» (comments above it are not part of it).
        const selector = match[1]!.trim().split("\n").pop()!;
        if (!/error|invalid/i.test(selector)) continue;
        expect({ file, selector, gold: /gold/.test(match[2]!) }).toEqual({
          file,
          selector,
          gold: false,
        });
      }
    }
    expect(
      rule(
        indexCss,
        ':where(.layout--brand) :is(input, select, textarea)[aria-invalid="true"]',
      ),
    ).toMatch(/border-color:\s*var\(--color-error\);/);
    expect(rule(indexCss, '[role="alert"]')).toMatch(
      /color:\s*var\(--color-error\);/,
    );
  });

  it("gold text, rings and button text stay readable (WCAG AA)", () => {
    const white = token("color-white");
    const cream = token("color-cream");
    for (const text of ["color-gold-text", "color-gold-text-deep"]) {
      expect(contrast(token(text), white)).toBeGreaterThanOrEqual(4.5);
      expect(contrast(token(text), cream)).toBeGreaterThanOrEqual(4.5);
    }
    expect(
      contrast(token("color-gold-text-deep"), token("color-gold-tint")),
    ).toBeGreaterThanOrEqual(4.5);
    // Black text on the gold buttons, at rest and on hover.
    expect(
      contrast(token("color-black"), token("color-gold")),
    ).toBeGreaterThanOrEqual(4.5);
    expect(
      contrast(token("color-black"), token("color-gold-hover")),
    ).toBeGreaterThanOrEqual(4.5);
  });
});
