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
  it("the layout root clips sideways overflow; html and body do not rubber-band sideways", () => {
    expect(ruleBody(indexCss, "html,\nbody")).toMatch(
      /overscroll-behavior-x:\s*none;/,
    );
    expect(ruleBody(indexCss, ".layout")).toMatch(/overflow-x:\s*clip;/);
    // Never on html/body: there it becomes «hidden» on the viewport, which can stay scrolled
    // sideways (card left of centre, empty band on the right). Never hidden anywhere: that
    // would make a scroll container and break the sticky header.
    expect(ruleBody(indexCss, "html,\nbody")).not.toMatch(/overflow/);
    expect(indexCss).not.toMatch(/overflow-x:\s*hidden/);
  });

  it("the shared card (/account/hedgehog) is never wider than its container and is centred", () => {
    const page = ruleBody(accountCss, ".page");
    expect(page).toMatch(
      /width:\s*min\(100%,\s*var\(--account-card-width\)\);/,
    );
    expect(page).toMatch(/margin:[^;]*\bauto\b/);
    // No viewport units or negative offsets on /account: the card follows its container.
    expect(accountCss).not.toMatch(/\d(vw|vi)\b/);
    expect(accountCss).not.toMatch(/margin[^;]*:\s*-/);
    // The dashboard's grids never overflow: every column may shrink (minmax(0, …)), and the
    // profile column is a fixed token.
    const columns = [
      ...accountCss.matchAll(/grid-template-columns:\s*([^;]+);/g),
    ].map((match) => match[1] ?? "");
    expect(columns.length).toBeGreaterThan(0);
    for (const value of columns) {
      expect(value).toMatch(
        /^(repeat\(\d, )?minmax\(0, 1fr\)\)?$|^var\(--account-profile-width\) minmax\(0, 1fr\)$/,
      );
    }
  });

  it("/account: the profile card on the left (sticky) only from the laptop; one column before", () => {
    expect(ruleBody(accountCss, ".dashboard")).toMatch(
      /flex-direction:\s*column;/,
    );
    expect(accountCss).toMatch(
      /@media \(min-width: 1024px\) \{\s*\.dashboard \{\s*display: grid;\s*grid-template-columns: var\(--account-profile-width\) minmax\(0, 1fr\);/,
    );
    expect(accountCss).toMatch(
      /@media \(min-width: 1024px\) \{[\s\S]*?\.profileCard \{\s*position: sticky;/,
    );
    expect(ruleBody(accountCss, ".profileCard")).not.toMatch(/position/);
    // The menu of sections only on a laptop.
    expect(ruleBody(accountCss, ".sections")).toMatch(/display:\s*none;/);
    expect(tokensCss).toMatch(/--account-profile-width:\s*280px;/);
    expect(tokensCss).toMatch(/--account-gap:\s*var\(--space-3\);/);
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

describe("/account: the card starts right under the header", () => {
  it("a small gap only on /account; other pages keep the header margin", () => {
    expect(ruleBody(accountCss, ".accountHome")).toMatch(
      /margin-top:\s*var\(--space-2\);/,
    );
    expect(
      ruleBody(accountCss, ":global(.layout):has(.accountHome) > header"),
    ).toMatch(/margin-bottom:\s*0;/);
    // The shared .page (also /account/hedgehog) keeps its offset.
    expect(ruleBody(accountCss, ".page")).toMatch(
      /margin:\s*var\(--auth-page-offset\) auto 0;/,
    );
  });
});

describe("/account: «Гардероб їжачка» on the avatar", () => {
  it("is a bare icon over the avatar: no circle, border or shadow", () => {
    const link = ruleBody(accountCss, ".wardrobe");
    expect(link).toMatch(/position:\s*absolute;/);
    expect(link).not.toMatch(/background|border:|box-shadow/);
    expect(ruleBody(accountCss, ".avatarBox")).toMatch(/position:\s*relative;/);
    // The card no longer positions anything in its corner.
    expect(ruleBody(accountCss, ".card")).not.toMatch(/position/);
  });

  it("the icon is ~25% larger than 26px (31–34px), the transparent hit area at least 44×44px", () => {
    const icon = Number(/--wardrobe-icon-size:\s*(\d+)px/.exec(tokensCss)?.[1]);
    const hit = Number(/--wardrobe-hit-size:\s*(\d+)px/.exec(tokensCss)?.[1]);
    expect(icon).toBeGreaterThanOrEqual(31);
    expect(icon).toBeLessThanOrEqual(34);
    expect(hit).toBeGreaterThanOrEqual(44);
    const link = ruleBody(accountCss, ".wardrobe");
    expect(link).toMatch(/width:\s*var\(--wardrobe-hit-size\);/);
    expect(link).toMatch(/height:\s*var\(--wardrobe-hit-size\);/);
  });

  it("the avatar is one clickable circle: pointer, light hover, gold focus ring, layers pass clicks through", () => {
    const link = ruleBody(accountCss, ".avatarLink");
    expect(link).toMatch(/cursor:\s*pointer;/);
    expect(link).toMatch(/border-radius:\s*50%;/);
    expect(link).toMatch(/transition:\s*transform 0\.2s/);
    expect(ruleBody(accountCss, ".avatarLink:hover")).toMatch(
      /transform:\s*scale\(1\.03\);/,
    );
    expect(ruleBody(accountCss, ".avatarLink:focus-visible")).toMatch(
      /outline:[^;]*var\(--color-gold\);/,
    );
    expect(ruleBody(accountCss, ".avatarLink img")).toMatch(
      /pointer-events:\s*none;/,
    );
  });

  it("hover and keyboard focus change the icon; focus shows a ring", () => {
    expect(
      ruleBody(
        accountCss,
        ".wardrobe:hover .wardrobeIcon,\n.wardrobe:focus-visible .wardrobeIcon",
      ),
    ).toMatch(/color:/);
    expect(ruleBody(accountCss, ".wardrobe:focus-visible")).toMatch(/outline:/);
  });
});

describe("/account/hedgehog: centred like /account", () => {
  const wardrobeCss = read("./HedgehogWardrobePage.module.css");
  const layoutTsx = read("../../shared/Layout.tsx");

  it("uses the same centred page and card as /account", () => {
    expect(ruleBody(wardrobeCss, ".page")).toMatch(
      /composes:\s*page from "\.\/AccountPage\.module\.css";/,
    );
    expect(ruleBody(wardrobeCss, ".card")).toMatch(
      /composes:\s*card from "\.\/AccountPage\.module\.css";/,
    );
    // nothing of its own that could push the card sideways
    expect(wardrobeCss).not.toMatch(/\d(vw|vi)\b/);
    expect(wardrobeCss).not.toMatch(/margin[^;]*:\s*-/);
    expect(wardrobeCss).not.toMatch(/position:\s*(absolute|fixed)/);
  });

  it("gets the wide container of /account (its card is wider than the narrow column)", () => {
    expect(layoutTsx).toMatch(/pathname\.startsWith\("\/account\/"\)/);
  });
});
