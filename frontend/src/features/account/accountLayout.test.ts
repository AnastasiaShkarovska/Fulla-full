import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

// The tests run without a DOM, so the layout is checked on the CSS itself: the rules that keep
// /account (and every page) from moving sideways. Measured in a real browser at 320–1440 px.
const read = (path: string) =>
  readFileSync(
    decodeURIComponent(new URL(path, import.meta.url).pathname),
    "utf8",
  );

const indexCss = read("../../index.css");
const tokensCss = read("../../shared/tokens.css");
const accountCss = read("./AccountPage.module.css");
const headerCss = read("../../shared/BuyerHeader.module.css");

/** The declarations of the first rule whose selector list is exactly `selector`. */
function ruleBody(css: string, selector: string): string {
  const escaped = selector.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const match = new RegExp(`(?:^|\\n)${escaped}\\s*\\{([^}]*)\\}`).exec(css);
  if (!match) throw new Error(`no rule for ${selector}`);
  return match[1] ?? "";
}

describe("/account: no horizontal overflow", () => {
  it("html and body clip sideways overflow and do not rubber-band sideways", () => {
    const body = ruleBody(indexCss, "html,\nbody");
    expect(body).toMatch(/overflow-x:\s*clip;/);
    expect(body).toMatch(/overscroll-behavior-x:\s*none;/);
    // clip, never hidden: hidden would make a scroll container and break the sticky header.
    expect(indexCss).not.toMatch(/overflow-x:\s*hidden/);
  });

  it("the card is never wider than its container and is centred", () => {
    const page = ruleBody(accountCss, ".page");
    expect(page).toMatch(
      /width:\s*min\(100%,\s*var\(--account-card-width\)\);/,
    );
    expect(page).toMatch(/margin:[^;]*\bauto\b/);
    // No viewport units or negative offsets on /account: the card follows its container.
    expect(accountCss).not.toMatch(/\d(vw|vi)\b/);
    expect(accountCss).not.toMatch(/margin[^;]*:\s*-/);
  });

  it("the account card is capped ~20% above the old narrow column", () => {
    expect(tokensCss).toMatch(
      /--account-card-max-width:\s*calc\(var\(--container-narrow\) \* 1\.2\);/,
    );
    expect(tokensCss).toMatch(
      /--account-card-width:\s*min\(\s*calc\(var\(--auth-card-width\) \* 1\.2\),\s*var\(--account-card-max-width\)\s*\);/,
    );
  });

  it("the tablet city list in the expanded header opens to the right of its button", () => {
    expect(headerCss).toMatch(
      /\.shell\[data-mode="expanded"\] \.cityPopup \{\s*right: auto;\s*left: 0;/,
    );
  });
});
