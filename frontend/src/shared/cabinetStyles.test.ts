import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

// The cabinets' look (the milky background, the warm frames, the gold buttons, titles and the
// gold «Вийти») stays in the cabinets: their tokens are used only by the cabinets' own styles.
const src = fileURLToPath(new URL("..", import.meta.url));

function cssFiles(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) return cssFiles(path);
    return name.endsWith(".css") ? [path] : [];
  });
}

/** Where the cabinet tokens may be used (relative to src). */
const ALLOWED = new Set([
  "shared/tokens.css",
  // `.layout--cabinet` only (Layout.tsx: /account…, /brand…).
  "index.css",
  "shared/goldButton.module.css",
  // `.submitGold`: SubmitButton tone="gold", used only on /account/profile.
  "shared/auth/AuthForm.module.css",
  // «Каталог» in the header: the same gold button as the search field.
  "shared/CatalogMenu/CatalogMenu.module.css",
  // `.cancelGold`: «Залишитися» of the buyer's logout dialog (cancelTone="gold", /account only).
  "shared/ConfirmDialog.module.css",
  // The search field in the header: the same gold underline and magnifier as «Категорії».
  "features/search/HeaderSearch.module.css",
  // «Повернути» of the «Повернути фільтри» toast (/ and /feed): the gold button on the dark plate.
  "features/catalog/RestoreFiltersToast.module.css",
  // The gold active dot / arrow of the hero carousel on the home page.
  "features/catalog/HeroCarousel.module.css",
  // The gold frame of one element on the feed page.
  "features/feed/FeedPage.module.css",
  // «Тема сайту»: the dark and «Для очей» values of every token, the cabinet ones included.
  "shared/themes.css",
  // ADR-0037: the brand awards' chips (cards, tiles, brand pages) are FULLA's gold and cream.
  "shared/RewardBadge/AwardChip.module.css",
  // ADR-0037: the administrator's «Нагороди» look like the brand cabinet (like its other pages).
  "features/admin/RewardsAdmin.module.css",
  // /plus: the FULLA+ plan card's gold frame and the gold «Підписка активна».
  "features/plus/PlusPage.module.css",
  // /certificate: «FULLA» in gold on the cherry certificate, the gold frames of the amounts.
  "features/certificate/CertificatePage.module.css",
  // /returns: the cards look like the cabinets' (the warm gold frame, gold headings).
  "features/returns/Returns.module.css",
]);
const CABINET_TOKEN = /--color-cream|--color-gold|goldButton\.module\.css/;

describe("cabinet styles stay in the cabinets", () => {
  it("only the cabinets' own files use the cabinet tokens", () => {
    const users = cssFiles(src)
      .filter((file) => CABINET_TOKEN.test(readFileSync(file, "utf8")))
      .map((file) => relative(src, file).split("\\").join("/"));
    const outside = users.filter(
      (file) =>
        !ALLOWED.has(file) &&
        !file.startsWith("features/account/") &&
        !file.startsWith("features/cabinet-"),
    );
    expect(outside).toEqual([]);
  });

  it("index.css uses the milky background only for .layout--cabinet", () => {
    const index = readFileSync(join(src, "index.css"), "utf8");
    // --color-cream) — the background itself, not --color-cream-border (the warm frame of the
    // brand cabinet's bar).
    const uses = [
      ...index.matchAll(/([^{}]+)\{[^}]*--color-cream\)[^}]*\}/g),
    ].map((match) => match[1]!.trim().split("\n").pop()!.trim());
    expect(uses).toEqual([".layout--cabinet"]);
  });
});
