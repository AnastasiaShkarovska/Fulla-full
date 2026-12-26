import { mkdirSync, writeFileSync } from "node:fs";
import { expect, test, type Page } from "@playwright/test";
import { AUTH_DIR } from "./paths";
import { mockAdvertise } from "./advertiseMocks";
import { mockNewArrivals } from "./newArrivalsMocks";
import { mockReturns, type ReturnsMock } from "./returnsMocks";
import { mockRewards, type RewardsMock } from "./rewardsMocks";

/**
 * Mobile audit: every page of the site (routes.tsx) on eight phone screens and a tablet. On each:
 * - no horizontal scroll: document.documentElement.scrollWidth <= innerWidth;
 * - no visible element sticks out of the screen (right > innerWidth + 1 or left < -1): its
 *   selector, CSS-module class and React component are listed;
 * - inputs have font-size >= 16px (otherwise iPhone zooms in on focus);
 * - buttons and links are at least 40×40 (a warning only, not a failure);
 * - the menu, the catalogue, the filters and the product card are opened where they exist and
 *   checked again;
 * - a full-page screenshot goes to e2e/screenshots/<screen>/<page>.png.
 * The findings of every page go to test-results/mobile-audit/<screen>/<page>.json for the
 * report (e2e/report.mjs → MOBILE_AUDIT.md).
 */

const SCREENS = [
  { name: "320x568", width: 320, height: 568 }, // iPhone SE (1st gen)
  { name: "360x780", width: 360, height: 780 }, // small Android
  { name: "375x667", width: 375, height: 667 }, // iPhone SE
  { name: "390x844", width: 390, height: 844 }, // iPhone 14
  { name: "393x852", width: 393, height: 852 }, // Pixel 7
  { name: "412x915", width: 412, height: 915 }, // large Galaxy / Pixel
  { name: "430x932", width: 430, height: 932 }, // iPhone Pro Max
  { name: "844x390", width: 844, height: 390 }, // phone in landscape
  { name: "768x1024", width: 768, height: 1024 }, // tablet (iPad mini, portrait)
] as const;

type Who = "guest" | "buyer" | "brand";
type Overlay = "menu" | "catalog" | "filters" | "card" | "ask";
type Route = {
  /** File name of the screenshot and the report's page name. */
  name: string;
  path: string;
  who?: Who;
  overlays?: Overlay[];
  /**
   * Returns and exchanges (ADR-0034): their API answered by e2e/returnsMocks.ts; «Новинки»
   * (ADR-0036): GET /api/search?new=true by e2e/newArrivalsMocks.ts.
   */
  mock?: ReturnsMock | RewardsMock | "new-arrivals" | "advertise-admin";
};

const INFO_SLUGS = [
  "contacts",
  "guarantees",
  "returns",
  "delivery",
  "bonuses",
  "gift-cards",
  "terms",
  "privacy",
  "tracking",
];

// From src/routes.tsx.
const ROUTES: Route[] = [
  { name: "home", path: "/", overlays: ["menu", "catalog", "card"] },
  {
    name: "catalog",
    path: "/categories",
    overlays: ["menu", "catalog", "filters", "card"],
  },
  { name: "feed", path: "/feed", overlays: ["menu", "filters"] },
  // «Образи» (ADR-0031 п. 8): every look of these 3 days.
  { name: "looks", path: "/looks", overlays: ["menu"] },
  // «Одяг на подію»: the events and one of them.
  { name: "events", path: "/events" },
  { name: "event", path: "/events/wedding" },
  // «Новинки» (ADR-0036): the menus' link, its own page.
  {
    name: "new-arrivals",
    path: "/categories?new=true",
    overlays: ["menu", "card"],
    mock: "new-arrivals",
  },
  {
    name: "search",
    path: "/search?q=сукня",
    overlays: ["filters", "card"],
  },
  { name: "sales", path: "/sales", overlays: ["filters"] },
  { name: "favorites", path: "/favorites" },
  { name: "plus", path: "/plus" },
  { name: "sell", path: "/sell", overlays: ["menu"] },
  { name: "advertise", path: "/advertise" },
  { name: "style", path: "/account/style" },
  { name: "terms", path: "/terms" },
  ...INFO_SLUGS.map((slug) => ({
    name: `info-${slug}`,
    path: `/info/${slug}`,
  })),
  { name: "login", path: "/login" },
  { name: "register", path: "/register" },
  { name: "forgot-password", path: "/forgot-password" },
  { name: "brand-register", path: "/brand/register" },
  { name: "not-found", path: "/no-such-page" },
  { name: "checkout-success", path: "/checkout/success" },
  { name: "checkout-failed", path: "/checkout/failed" },
  { name: "cart", path: "/cart", who: "buyer" },
  { name: "checkout", path: "/checkout", who: "buyer" },
  { name: "account", path: "/account", who: "buyer", overlays: ["menu"] },
  { name: "account-hedgehog", path: "/account/hedgehog", who: "buyer" },
  // The tabs of the cabinet; the old addresses below lead to them.
  { name: "account-details", path: "/account?tab=details", who: "buyer" },
  {
    name: "account-details-edit",
    path: "/account?tab=details&edit=personal",
    who: "buyer",
  },
  { name: "account-returns", path: "/account?tab=returns", who: "buyer" },
  { name: "account-profile", path: "/account/profile", who: "buyer" },
  { name: "account-orders", path: "/account/orders", who: "buyer" },
  // «Запитати бренд» (ADR-0035): «Мої питання», and the question dialog (a bottom sheet on a
  // phone) opened from the back of a product card.
  { name: "questions", path: "/questions", who: "buyer" },
  { name: "ask-brand", path: "/", who: "buyer", overlays: ["ask"] },
  { name: "ask-brand-guest", path: "/", overlays: ["ask"] },
  { name: "brand-home", path: "/brand", who: "brand", overlays: ["menu"] },
  { name: "brand-profile", path: "/brand/profile", who: "brand" },
  { name: "brand-products", path: "/brand/products", who: "brand" },
  { name: "brand-product-new", path: "/brand/products/new", who: "brand" },
  { name: "brand-orders", path: "/brand/orders", who: "brand" },
  { name: "brand-reviews", path: "/brand/reviews", who: "brand" },
  { name: "brand-questions", path: "/brand/questions", who: "brand" },
  // Returns and exchanges (ADR-0034): the buyer's, the brand's and the administrator's pages.
  { name: "returns-guest", path: "/returns", overlays: ["menu"] },
  { name: "returns", path: "/returns", who: "buyer", mock: "buyer" },
  {
    name: "returns-pick",
    path: "/returns?step=pick",
    who: "buyer",
    mock: "buyer",
  },
  {
    name: "returns-form",
    path: "/returns?order=bo-e2e",
    who: "buyer",
    mock: "buyer",
  },
  {
    name: "returns-request",
    path: "/returns/r-e2e",
    who: "buyer",
    mock: "buyer",
  },
  {
    name: "brand-returns",
    path: "/brand/returns",
    who: "brand",
    mock: "brand",
  },
  {
    name: "brand-profile-returns",
    path: "/brand/profile",
    who: "brand",
    mock: "brand",
  },
  { name: "admin-login", path: "/admin/login" },
  { name: "admin-returns", path: "/admin/returns", mock: "admin" },
  {
    name: "admin-returns-disputes",
    path: "/admin/returns?status=DISPUTE",
    mock: "admin",
  },
  { name: "admin-return", path: "/admin/returns/r-e2e", mock: "admin" },
  // Brand rewards (ADR-0037): «Бренд тижня» first on the home page, the award chips on cards,
  // tiles and the brand page, the cabinet's «Нагороди» and «Як це працює», the admin's tab.
  {
    name: "rewards-home",
    path: "/",
    overlays: ["card"],
    mock: "rewards-buyer",
  },
  {
    name: "rewards-brand-page",
    path: "/?brand=andre%20tan",
    mock: "rewards-buyer",
  },
  {
    name: "brand-rewards",
    path: "/brand/rewards",
    who: "brand",
    mock: "rewards-brand",
  },
  {
    name: "brand-rewards-how",
    path: "/brand/rewards/how",
    who: "brand",
    mock: "rewards-brand",
  },
  { name: "admin-rewards", path: "/admin/rewards", mock: "rewards-admin" },
  {
    name: "admin-advertise",
    path: "/admin/advertise",
    mock: "advertise-admin",
  },
];

const OPENERS: Record<Exclude<Overlay, "card" | "ask">, RegExp> = {
  menu: /^(Відкрити меню|Меню)$/i,
  catalog: /^(Відкрити каталог|Каталог)$/i,
  filters: /^Фільтри/i,
};

type Offender = {
  selector: string;
  component: string;
  left: number;
  right: number;
  /** How far it sticks out, px (right of the screen or left of it). */
  over: number;
  fixed: boolean;
  /** The box that cuts it at the screen edge (no scroll, but the content is cut off). */
  cutBy: string | null;
};
type Small = {
  selector: string;
  component: string;
  width: number;
  height: number;
  text: string;
};
type Audit = {
  url: string;
  innerWidth: number;
  scrollWidth: number;
  offenders: Offender[];
  smallTargets: Small[];
  smallInputs: (Small & { fontSize: number })[];
};

/** Runs in the page: the overflow, touch-target and input checks. */
function audit(): Audit {
  const vw = window.innerWidth;

  const localClass = (c: string) => {
    // Vite CSS modules in dev: _<local>_<hash>
    const m = /^_(.+)_[a-z0-9]{5}$/i.exec(c);
    return m ? m[1]! : c;
  };
  const describe = (el: Element) => {
    const parts: string[] = [];
    let node: Element | null = el;
    for (let i = 0; node && i < 3 && node !== document.body; i++) {
      const classes = [...node.classList].map(localClass).slice(0, 2);
      parts.unshift(
        node.tagName.toLowerCase() +
          (node.id ? `#${node.id}` : "") +
          classes.map((c) => `.${c}`).join(""),
      );
      node = node.parentElement;
    }
    return parts.join(" > ");
  };
  const component = (el: Element) => {
    const key = Object.keys(el).find((k) => k.startsWith("__reactFiber$"));
    type Fiber = { type?: unknown; return?: Fiber | null };
    let fiber = key
      ? ((el as unknown as Record<string, Fiber>)[key] ?? null)
      : null;
    while (fiber) {
      const t = fiber.type as { name?: string; displayName?: string } | null;
      const name =
        typeof fiber.type === "function" ? (t?.displayName ?? t?.name) : null;
      if (name && !/^(Anonymous|Fragment|Link|NavLink|Outlet)$/.test(name)) {
        return name;
      }
      fiber = fiber.return ?? null;
    }
    return "?";
  };
  const visible = (el: Element, r: DOMRect) => {
    if (r.width === 0 || r.height === 0) return false;
    const s = getComputedStyle(el);
    return (
      s.visibility !== "hidden" && s.display !== "none" && s.opacity !== "0"
    );
  };
  /**
   * Whether an element past the screen edge is hidden on purpose: inside a horizontal scroller
   * (a carousel: overflow-x auto/scroll), or cut by a box whose edge is inside the screen. A box
   * cut exactly at the screen edge (.layout's overflow-x: clip guard) does not count: the user
   * sees the content cut off there, so it is reported with that box in `cutBy`.
   */
  const containment = (el: Element, r: DOMRect) => {
    let cutBy: string | null = null;
    for (
      let p = el.parentElement;
      p && p !== document.documentElement;
      p = p.parentElement
    ) {
      const s = getComputedStyle(p);
      if (s.overflowX === "visible") continue;
      if (s.overflowX === "auto" || s.overflowX === "scroll") {
        return { hidden: true, cutBy };
      }
      const pr = p.getBoundingClientRect();
      const insideRight = r.right <= vw + 1 || pr.right < vw - 1;
      const insideLeft = r.left >= -1 || pr.left > 1;
      if (insideRight && insideLeft) return { hidden: true, cutBy };
      cutBy ??= describe(p);
    }
    return { hidden: false, cutBy };
  };
  const sticksOut = (r: DOMRect) => r.right > vw + 1 || r.left < -1;

  const offenders: Offender[] = [];
  for (const el of document.body.querySelectorAll("*")) {
    const r = el.getBoundingClientRect();
    if (!sticksOut(r) || !visible(el, r)) continue;
    const { hidden, cutBy } = containment(el, r);
    if (hidden) continue;
    // Only the outermost: an element whose parent sticks out as well is a part of it.
    const parent = el.parentElement;
    if (parent && parent !== document.body) {
      const pr = parent.getBoundingClientRect();
      if (
        sticksOut(pr) &&
        visible(parent, pr) &&
        !containment(parent, pr).hidden
      ) {
        continue;
      }
    }
    let fixed = false;
    for (let p: Element | null = el; p; p = p.parentElement) {
      if (getComputedStyle(p).position === "fixed") fixed = true;
    }
    offenders.push({
      selector: describe(el),
      component: component(el),
      left: Math.round(r.left),
      right: Math.round(r.right),
      over: Math.round(Math.max(r.right - vw, -r.left)),
      fixed,
      cutBy,
    });
  }

  const smallTargets: Small[] = [];
  for (const el of document.querySelectorAll(
    "button, a[href], [role=button], [role=link]",
  )) {
    const r = el.getBoundingClientRect();
    // On the screen (not in a closed off-canvas panel or past a carousel's edge).
    if (!visible(el, r) || r.right <= 0 || r.left >= vw) continue;
    if (r.width < 40 || r.height < 40) {
      smallTargets.push({
        selector: describe(el),
        component: component(el),
        width: Math.round(r.width),
        height: Math.round(r.height),
        text: (el.getAttribute("aria-label") ?? el.textContent ?? "")
          .trim()
          .slice(0, 40),
      });
    }
  }

  const smallInputs: (Small & { fontSize: number })[] = [];
  for (const el of document.querySelectorAll("input, textarea, select")) {
    const type = (el as HTMLInputElement).type;
    if (
      /^(hidden|checkbox|radio|range|file|submit|button|reset|image|color)$/.test(
        type,
      )
    )
      continue;
    const r = el.getBoundingClientRect();
    if (!visible(el, r)) continue;
    const fontSize = parseFloat(getComputedStyle(el).fontSize);
    if (fontSize < 16) {
      smallInputs.push({
        selector: describe(el),
        component: component(el),
        width: Math.round(r.width),
        height: Math.round(r.height),
        text:
          (el as HTMLInputElement).name ||
          el.getAttribute("aria-label") ||
          (el as HTMLInputElement).placeholder ||
          "",
        fontSize,
      });
    }
  }

  return {
    url: location.pathname + location.search,
    innerWidth: vw,
    scrollWidth: document.documentElement.scrollWidth,
    offenders,
    smallTargets,
    smallInputs,
  };
}

async function open(page: Page, path: string) {
  await page.goto(path, { waitUntil: "load" });
  await page.waitForLoadState("networkidle", { timeout: 8000 }).catch(() => {});
  await page.waitForTimeout(800);
}

/** Opens an overlay; false when the page has no such control. */
async function openOverlay(page: Page, overlay: Overlay): Promise<boolean> {
  if (overlay === "ask") return openAskBrand(page);
  const opener =
    overlay === "card"
      ? page.getByRole("button", { name: /^Відкрити картку/ }).first()
      : page
          .getByRole("button", { name: OPENERS[overlay], expanded: false })
          .first();
  if (!(await opener.isVisible().catch(() => false))) return false;
  await opener.click();
  await page.waitForTimeout(900);
  return true;
}

/**
 * «Запитати бренд»: the first card opened, turned to its back, the button pressed. A buyer gets
 * the question dialog (a bottom sheet on a phone), a guest «Увійдіть, щоб запитати».
 */
async function openAskBrand(page: Page): Promise<boolean> {
  const card = page.getByRole("button", { name: /^Відкрити картку/ }).first();
  if (!(await card.isVisible().catch(() => false))) return false;
  await card.click();
  await page.waitForTimeout(900);
  const flip = page.getByRole("button", { name: /перевернути/i }).first();
  if (await flip.isVisible().catch(() => false)) {
    await flip.click();
    await page.waitForTimeout(600);
  }
  const ask = page.getByRole("button", { name: "Запитати бренд" }).first();
  if (!(await ask.isVisible().catch(() => false))) return false;
  await ask.click();
  await page.waitForTimeout(900);
  return true;
}

for (const screen of SCREENS) {
  test.describe(screen.name, () => {
    test.use({
      viewport: { width: screen.width, height: screen.height },
      isMobile: true,
      hasTouch: true,
      deviceScaleFactor: 2,
    });

    for (const route of ROUTES) {
      const who = route.who ?? "guest";
      test.describe(route.name, () => {
        if (who !== "guest") {
          test.use({ storageState: `${AUTH_DIR}${who}.json` });
        }

        test(`${route.name} ${route.path}`, async ({ page }) => {
          const shots = new URL(
            `./screenshots/${screen.name}/`,
            import.meta.url,
          ).pathname;
          const data = new URL(
            `../test-results/mobile-audit/${screen.name}/`,
            import.meta.url,
          ).pathname;
          mkdirSync(shots, { recursive: true });
          mkdirSync(data, { recursive: true });

          const states: Record<string, Audit> = {};
          if (route.mock === "new-arrivals") await mockNewArrivals(page);
          else if (route.mock === "advertise-admin") await mockAdvertise(page);
          else if (route.mock?.startsWith("rewards-"))
            await mockRewards(page, route.mock as RewardsMock);
          else if (route.mock !== undefined)
            await mockReturns(page, route.mock as ReturnsMock);
          await open(page, route.path);
          states.page = await page.evaluate(audit);
          await page.screenshot({
            path: `${shots}${route.name}.png`,
            fullPage: true,
          });

          for (const overlay of route.overlays ?? []) {
            await open(page, route.path);
            if (!(await openOverlay(page, overlay))) continue;
            states[overlay] = await page.evaluate(audit);
            await page.screenshot({
              path: `${shots}${route.name}--${overlay}.png`,
              fullPage: true,
            });
          }

          writeFileSync(
            `${data}${route.name}.json`,
            JSON.stringify(
              {
                screen: screen.name,
                page: route.name,
                path: route.path,
                who,
                states,
              },
              null,
              2,
            ),
          );

          for (const [state, a] of Object.entries(states)) {
            if (a.smallTargets.length > 0) {
              test.info().annotations.push({
                type: "warning",
                description: `${state}: ${a.smallTargets.length} buttons/links smaller than 40×40`,
              });
            }
            expect
              .soft(a.scrollWidth, `${state}: horizontal scroll`)
              .toBeLessThanOrEqual(a.innerWidth);
            expect
              .soft(
                a.offenders.map((o) => `${o.selector} (+${o.over}px)`),
                `${state}: elements past the screen edge`,
              )
              .toEqual([]);
            expect
              .soft(
                a.smallInputs.map((i) => `${i.selector} ${i.fontSize}px`),
                `${state}: inputs under 16px (iPhone zooms)`,
              )
              .toEqual([]);
          }
        });
      });
    }
  });
}
