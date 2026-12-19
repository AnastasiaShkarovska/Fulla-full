import type { Page, Route } from "@playwright/test";

/**
 * Brand rewards (ADR-0037) in the mobile audit: the answers of their API are fixed here
 * (page.route), so the home page's «Бренд тижня» slide, the award chips on cards, tiles and the
 * brand page, the cabinet's «Нагороди» and the administrator's page are checked with full, long
 * data whatever the local database holds. The rules are covered by the backend's RewardsApiTest
 * and RewardsFlowTest.
 */

export type RewardsMock = "rewards-buyer" | "rewards-brand" | "rewards-admin";

const LONG_BRAND = "Майстерня українського одягу «Вишиванкова Полтавщина»";
const now = Date.now();
const DAY = 24 * 60 * 60 * 1000;
const iso = (days: number) => new Date(now + days * DAY).toISOString();

/** Brands of the dev catalogue (and one long name), with every kind of award. */
const PUBLIC = {
  brandOfWeek: { brandName: "Andre Tan", startsAt: iso(-1), endsAt: iso(4) },
  brands: [
    {
      brandName: "Andre Tan",
      tier: "GOLD",
      badges: [
        "BUYERS_FAVORITE",
        "FAST_SHIPPING",
        "FAST_REPLIES",
        "FEW_RETURNS",
      ],
      feedBoost: 1.2,
      newBrand: false,
    },
    {
      brandName: "Gunia Project",
      tier: "SILVER",
      badges: ["FEW_RETURNS"],
      feedBoost: 1.1,
      newBrand: false,
    },
    {
      brandName: "Gepur",
      tier: "NEW",
      badges: ["BUYERS_FAVORITE"],
      feedBoost: 1,
      newBrand: false,
    },
    {
      brandName: LONG_BRAND,
      tier: "GOLD",
      badges: ["FAST_SHIPPING"],
      feedBoost: 1.2,
      newBrand: false,
    },
  ],
};

const progress = (
  badge: string,
  earned: boolean,
  sample: number,
  minSample: number,
  missing: number,
  value: number | null,
  target: number,
) => ({
  badge,
  earned,
  revoked: false,
  value,
  target,
  sample,
  minSample,
  missing,
});

const CABINET = {
  tier: "SILVER",
  feedBoost: 1.43,
  newBrandUntil: iso(9),
  nextTier: {
    tier: "GOLD",
    orders: 64,
    ordersNeeded: 100,
    ordersMissing: 36,
    ratingNeeded: 4.3,
    rating: 4.12,
  },
  badges: [
    progress("BUYERS_FAVORITE", false, 7, 10, 3, 4.8, 4.5),
    progress("FAST_SHIPPING", true, 24, 10, 0, 0.96, 0.9),
    {
      ...progress("FAST_REPLIES", false, 8, 5, 0, 30.5, 24),
      revoked: true,
      revokedUntil: iso(20),
    },
    progress("FEW_RETURNS", false, 25, 20, 15, 0.08, 0.05),
  ],
  brandOfWeek: {
    current: false,
    eligible: true,
    orders: 3,
    items: 4,
    leaderOrders: 12,
    ordersMissing: 10,
    itemsMissing: 1,
    minItems: 5,
    weekEndsAt: iso(5),
  },
  history: [
    { startsAt: iso(-28), endsAt: iso(-23), revoked: false },
    { startsAt: iso(-70), endsAt: iso(-65), revoked: true },
  ],
};

const numbers = {
  completedOrders90d: 128,
  verifiedReviews: 46,
  ratingAverage: 4.71,
  shippedFast: 40,
  shippingSample: 42,
  replyMedianHours: 3.5,
  replySample: 18,
  returnedItems90d: 2,
  soldItems90d: 160,
};

const ADMIN = {
  brandOfWeek: {
    brandId: "b-andre",
    brandName: "Andre Tan",
    startsAt: iso(-1),
    endsAt: iso(4),
    completedOrders: 17,
    items: 26,
    amountUah: 84600,
    reviews: 5,
  },
  brands: [
    {
      brandId: "b-andre",
      brandName: "Andre Tan",
      tier: "GOLD",
      badges: [
        "BUYERS_FAVORITE",
        "FAST_SHIPPING",
        "FAST_REPLIES",
        "FEW_RETURNS",
      ],
      feedBoost: 1.2,
      numbers,
      revocations: [],
    },
    {
      brandId: "b-long",
      brandName: LONG_BRAND,
      tier: "SILVER",
      badges: ["FAST_SHIPPING"],
      feedBoost: 1.1,
      numbers,
      revocations: [
        {
          reward: "FEW_RETURNS",
          reason:
            "Повернення від одного й того самого покупця без пояснення причини, перевіряємо замовлення",
          createdAt: iso(-2),
          until: iso(28),
        },
      ],
    },
  ],
};

const json = (route: Route, body: unknown) =>
  route.fulfill({
    status: 200,
    contentType: "application/json",
    body: JSON.stringify(body),
  });

export async function mockRewards(page: Page, side: RewardsMock) {
  // Every page asks for the public list (the chips, the hero, the feed's boost).
  await page.route(/\/api\/rewards$/, (route) => json(route, PUBLIC));
  if (side === "rewards-brand")
    await page.route(/\/api\/cabinet\/rewards$/, (route) =>
      json(route, CABINET),
    );
  if (side === "rewards-admin") {
    await page.route(/\/api\/session$/, (route) =>
      json(route, { accountType: "ADMIN", email: "admin@fulla.example" }),
    );
    await page.route(/\/api\/admin\/rewards$/, (route) => json(route, ADMIN));
  }
}
