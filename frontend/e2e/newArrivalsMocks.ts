import type { Page } from "@playwright/test";

/**
 * «Новинки» (ADR-0036) in the mobile audit: GET /api/search?new=true answered here (page.route),
 * with long names in both week groups, so the page is checked whichever backend the dev server
 * runs (an older one has no new=true). The rule itself is covered by NewArrivalsTest.
 */

const DAY = 24 * 60 * 60 * 1000;
const LONG_NAME =
  "Лляна сукня-сорочка максі з поясом і довгими рукавами «Полтавські луки»";
const LONG_BRAND = "Майстерня українського одягу «Вишиванкова Полтавщина»";

function card(index: number, daysAgo: number) {
  const first = new Date(Date.now() - daysAgo * DAY);
  return {
    id: `new-e2e-${index}`,
    name: index % 2 === 0 ? LONG_NAME : `Сорочка ${index}`,
    brandName: index % 3 === 0 ? LONG_BRAND : "MINT",
    priceUah: 1200 + index * 100,
    photoUrl: `/api/images/00000000-0000-0000-0000-${String(index).padStart(12, "0")}`,
    productUrl: `https://brand.example/new-${index}`,
    category: "dresses",
    gender: "WOMEN",
    brandStoreCities: [],
    publishedAt: first.toISOString(),
    firstPublishedAt: first.toISOString(),
    isNew: true,
    newUntil: new Date(first.getTime() + 14 * DAY).toISOString(),
  };
}

const ITEMS = Array.from({ length: 14 }, (_, i) =>
  card(i, i < 8 ? i * 0.8 : 8 + i * 0.3),
);

export async function mockNewArrivals(page: Page) {
  await page.route(/\/api\/search\?.*new=true/, (route) =>
    route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({
        items: ITEMS,
        page: 1,
        pageSize: 36,
        totalItems: ITEMS.length,
        totalPages: 1,
        facets: {
          brands: [],
          categories: [],
          sizes: [],
          colors: [],
          price: null,
        },
        newWindowDays: 14,
      }),
    }),
  );
}
