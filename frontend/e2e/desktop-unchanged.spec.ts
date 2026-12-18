import { expect, test, type Page } from "@playwright/test";
import { AUTH_DIR } from "./paths";

/**
 * Desktop regression check (1440×900): full-page screenshots of the home page, the catalogue
 * and the cart, compared pixel by pixel with a baseline taken from another version of the code.
 * Only with DESKTOP_COMPARE=1 (playwright.config.ts):
 *   1. on the baseline version: DESKTOP_COMPARE=1 npx playwright test --project desktop --update-snapshots
 *   2. on the version to check: DESKTOP_COMPARE=1 npx playwright test --project desktop
 * The baseline stays in test-results/desktop-baseline (git-ignored).
 */

const PAGES = [
  { name: "home", path: "/", who: "guest" },
  { name: "catalog", path: "/categories", who: "guest" },
  { name: "cart", path: "/cart", who: "buyer" },
] as const;

/** Every picture loaded (lazy ones too) and nothing moving, so two runs give the same pixels. */
async function settle(page: Page) {
  await page
    .waitForLoadState("networkidle", { timeout: 15_000 })
    .catch(() => {});
  await page.evaluate(async () => {
    for (const img of document.querySelectorAll("img")) img.loading = "eager";
    await Promise.all(
      [...document.images].map((img) =>
        img.complete
          ? null
          : new Promise((resolve) => {
              img.addEventListener("load", resolve, { once: true });
              img.addEventListener("error", resolve, { once: true });
              setTimeout(resolve, 8000);
            }),
      ),
    );
    await document.fonts.ready;
  });
  await page.waitForTimeout(1000);
}

test.use({
  viewport: { width: 1440, height: 900 },
  isMobile: false,
  hasTouch: false,
  deviceScaleFactor: 1,
});

for (const p of PAGES) {
  test.describe(p.name, () => {
    if (p.who === "buyer") test.use({ storageState: `${AUTH_DIR}buyer.json` });

    test(`${p.name} ${p.path} at 1440×900`, async ({ page }) => {
      // The same page every time: the catalogue's order is shuffled with Math.random() on
      // every load, and the sale countdown follows the clock. A seeded Math.random (mulberry32)
      // and a fixed clock make two runs comparable.
      await page.addInitScript(() => {
        let state = 0x2f6b_1a3d;
        Math.random = () => {
          state = (state + 0x6d2b79f5) | 0;
          let t = Math.imul(state ^ (state >>> 15), 1 | state);
          t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
          return ((t ^ (t >>> 14)) >>> 0) / 4_294_967_296;
        };
      });
      await page.clock.setFixedTime(new Date("2026-12-18T12:00:00Z"));
      await page.goto(p.path, { waitUntil: "load" });
      await settle(page);
      await expect(page).toHaveScreenshot(`${p.name}-1440x900.png`, {
        fullPage: true,
        animations: "disabled",
        caret: "hide",
        maxDiffPixels: 0,
        threshold: 0,
        timeout: 30_000,
      });
    });
  });
}
