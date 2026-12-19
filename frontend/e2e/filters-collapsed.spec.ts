import { expect, test, type Page } from "@playwright/test";

/**
 * The filter panel (features/catalog/FilterPanel) opens with every group collapsed, on every
 * opening, on every page that has it, on a phone and on a laptop: a group opened before the
 * panel was closed is collapsed again at the next opening. A group with a choice is collapsed
 * too; its heading counts the choice («Розмір · 1»).
 * Runs with `npm run test:mobile` (the "mobile" project of playwright.config.ts).
 */

const PAGES = [
  { name: "catalog", path: "/categories" },
  { name: "brand", path: "/categories?brand=andre%20tan" },
  { name: "feed", path: "/feed" },
  { name: "search", path: "/search?q=сукня" },
] as const;

const SCREENS = [
  { name: "phone", width: 390, height: 844 },
  { name: "laptop", width: 1280, height: 800 },
] as const;

const TOGGLE = "#filters-bar-toggle";

/** «Фільтри» of the row over the page: the panel opens; its group toggles are returned. */
async function openPanel(page: Page) {
  const toggle = page.locator(TOGGLE);
  await expect(toggle).toBeVisible();
  await expect(toggle).toHaveAttribute("aria-expanded", "false");
  await toggle.click();
  const panelId = await toggle.getAttribute("aria-controls");
  expect(panelId).toBeTruthy();
  const panel = page.locator(`[id="${panelId}"]`);
  await expect(panel).toBeVisible();
  const groups = panel.locator("section > h3 > button[aria-expanded]");
  await expect(groups.first()).toBeVisible();
  return { panel, groups };
}

async function expectAllCollapsed(groups: ReturnType<Page["locator"]>) {
  const count = await groups.count();
  expect(count).toBeGreaterThan(0);
  for (let i = 0; i < count; i++) {
    await expect(groups.nth(i)).toHaveAttribute("aria-expanded", "false");
  }
}

for (const screen of SCREENS) {
  test.describe(`filters collapsed: ${screen.name}`, () => {
    test.use({ viewport: { width: screen.width, height: screen.height } });

    for (const { name, path } of PAGES) {
      test(`${name}: every opening starts collapsed`, async ({ page }) => {
        await page.goto(path, { waitUntil: "load" });

        const first = await openPanel(page);
        await expectAllCollapsed(first.groups);

        // Open one group, then close the panel with its ✕.
        await first.groups.first().click();
        await expect(first.groups.first()).toHaveAttribute(
          "aria-expanded",
          "true",
        );
        await first.panel
          .getByRole("button", { name: "Закрити фільтри" })
          .click();
        await expect(first.panel).toBeHidden();

        // The next opening: collapsed again.
        const second = await openPanel(page);
        await expectAllCollapsed(second.groups);
      });
    }

    test("a chosen size: «Розмір» collapsed, its heading says «Розмір · 1»", async ({
      page,
    }) => {
      await page.goto("/categories?size=M", { waitUntil: "load" });
      const { groups } = await openPanel(page);
      await expectAllCollapsed(groups);
      await expect(groups.filter({ hasText: "Розмір" })).toContainText(
        "Розмір · 1",
      );
    });
  });
}
