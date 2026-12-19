import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { ReactNode } from "react";
import { renderToString } from "react-dom/server";
import { MemoryRouter } from "react-router";
import { describe, expect, it } from "vitest";
import type {
  AdminRewards,
  BrandSummary,
  CabinetRewards,
  FeedCard,
  PublicRewards,
} from "../../api/types";
import {
  AdminRewardsView,
  removableRewards,
} from "../../features/admin/RewardsAdminPage";
import { BrandTileView } from "../../features/catalog/BrandTiles";
import { BrandHeader } from "../../features/catalog/CatalogPage";
import { BrandBannerSlideView } from "../../features/catalog/BrandBannerSlide";
import { heroSlidesWithLead } from "../../features/catalog/heroSlides";
import {
  BrandRewardsHowView,
  BrandRewardsView,
} from "../../features/cabinet-rewards/BrandRewardsPage";
import {
  badgeBar,
  tierBar,
  weekBars,
  weekRange,
} from "../../features/cabinet-rewards/rewardsProgress";
import { rewardsTexts as t } from "../messages";
import { ProductTile } from "../ProductCard/ProductTile";
import {
  AWARD_ORDER,
  awardsOf,
  BrandAwardsContext,
  brandAwards,
  type BrandAwards,
} from "../rewards";
import { AwardChipView, AwardRow } from "./AwardChip";

/** ADR-0037 on the buyer side, the brand cabinet and the administrator's page. */

const rewards: PublicRewards = {
  brandOfWeek: {
    brandName: "Lileya",
    startsAt: "2027-01-11T22:00:00Z",
    endsAt: "2027-01-16T22:00:00Z",
  },
  brands: [
    {
      brandName: "Lileya",
      tier: "SILVER",
      badges: ["FAST_REPLIES", "BUYERS_FAVORITE"],
      feedBoost: 1.1,
      newBrand: false,
    },
    {
      brandName: "Gunia Project",
      tier: "GOLD",
      badges: ["FEW_RETURNS"],
      feedBoost: 1.2,
      newBrand: false,
    },
    {
      brandName: "Bevza",
      tier: "NEW",
      badges: [],
      feedBoost: 1.3,
      newBrand: true,
    },
  ],
};

const card = (brandName: string): FeedCard => ({
  id: `p-${brandName}`,
  name: "Сукня",
  brandName,
  priceUah: 2400,
  photoUrl: "https://img.example/p.jpg",
  productUrl: "https://brand.example/p",
});

function withAwards(awards: BrandAwards, node: ReactNode): string {
  return renderToString(
    <QueryClientProvider client={new QueryClient()}>
      <MemoryRouter>
        <BrandAwardsContext.Provider value={awards}>
          {node}
        </BrandAwardsContext.Provider>
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

describe("a brand's awards", () => {
  it("«Бренд тижня», the level and the badges, heaviest first; nothing for a brand without", () => {
    const awards = brandAwards(rewards);
    expect(awardsOf(awards, "Lileya")).toEqual([
      "BRAND_OF_WEEK",
      "BUYERS_FAVORITE",
      "FAST_REPLIES",
      "SILVER",
    ]);
    // The brand's key, whatever the spelling.
    expect(awardsOf(awards, "  gunia project ")).toEqual([
      "GOLD",
      "FEW_RETURNS",
    ]);
    // The new-brand boost alone is not an award to show.
    expect(awardsOf(awards, "Bevza")).toEqual([]);
    expect(awardsOf(brandAwards(undefined), "Lileya")).toEqual([]);
    expect(AWARD_ORDER[0]).toBe("BRAND_OF_WEEK");
  });

  it("a chip: icon and word, the hint as a tooltip described by it, a short word on cards", () => {
    const html = renderToString(<AwardChipView kind="BUYERS_FAVORITE" />);
    const hintId = /aria-describedby="([^"]+)"/.exec(html)?.[1];
    expect(hintId).toBeTruthy();
    expect(html).toContain(`id="${hintId}" role="tooltip"`);
    expect(html).toContain(t.badges.BUYERS_FAVORITE);
    expect(html).toContain(t.badgeHints.BUYERS_FAVORITE);
    expect(html).toContain(
      'aria-label="' + t.infoLabel(t.badges.BUYERS_FAVORITE) + '"',
    );
    expect(html).toContain('type="button"');
    expect(html).toContain('data-no-swipe=""');
    expect(html).toContain("<svg");
    const small = renderToString(
      <AwardChipView kind="BUYERS_FAVORITE" size="sm" />,
    );
    expect(small).toContain(`>${t.badgesShort.BUYERS_FAVORITE}<`);
    // A tap opens the hint (phones have no hover).
    expect(renderToString(<AwardChipView kind="GOLD" open />)).toContain(
      "data-open",
    );
  });

  it("a product card shows at most one chip, the heaviest; none without awards", () => {
    const awards = brandAwards(rewards);
    const lileya = withAwards(awards, <ProductTile card={card("Lileya")} />);
    expect(lileya.match(/data-award=/g)).toHaveLength(1);
    expect(lileya).toContain('data-award="BRAND_OF_WEEK"');
    const gunia = withAwards(
      awards,
      <ProductTile card={card("Gunia Project")} />,
    );
    expect(gunia).toContain('data-award="GOLD"');
    const none = withAwards(awards, <ProductTile card={card("Bevza")} />);
    expect(none).not.toContain("data-award");
    // Outside the provider (a card alone): no chip, no query needed.
    expect(
      withAwards(new Map(), <ProductTile card={card("Lileya")} />),
    ).not.toContain("data-award");
  });

  it("the brand page row lists every award; a brand tile its heaviest, beside its link", () => {
    const row = renderToString(<AwardRow kinds={["GOLD", "FEW_RETURNS"]} />);
    expect(row).toContain(`aria-label="${t.brandBadgesLabel}"`);
    expect(row.match(/data-award=/g)).toHaveLength(2);
    expect(renderToString(<AwardRow kinds={[]} />)).toBe("");
    const tile = renderToString(
      <MemoryRouter>
        <BrandTileView
          option={{ key: "gunia project", label: "Gunia Project", count: 12 }}
          logoUrl={null}
          onLogoError={() => {}}
          award="GOLD"
        />
      </MemoryRouter>,
    );
    // Not inside the <a>: a button may not be in a link.
    const link = tile.slice(tile.indexOf("<a "), tile.indexOf("</a>"));
    expect(link).not.toContain("data-award");
    expect(tile).toContain('data-award="GOLD"');
  });
});

describe("the brand page", () => {
  it("every award of the brand under its name, each with its hint", () => {
    const html = withAwards(
      brandAwards(rewards),
      <BrandHeader label="Lileya" count={12} />,
    );
    expect(html).toContain(">Lileya</h1>");
    expect(html.match(/data-award=/g)).toHaveLength(4);
    expect(html.match(/role="tooltip"/g)).toHaveLength(4);
    expect(html).toContain(t.brandOfWeekHint);
  });
});

describe("«Бренд тижня» on the home page", () => {
  const brands = [
    {
      key: "lileya",
      name: "Lileya",
      productCount: 3,
      logoUrl: "https://img.example/lileya-logo.png",
    } as BrandSummary,
  ];
  const items: FeedCard[] = [
    {
      ...card("Lileya"),
      id: "a",
      colors: [{ name: "Бежевий", hex: "#e8dfcf" }],
    },
  ] as FeedCard[];

  it("the first slide: the small «Бренд тижня» mark, the logo, the name and «Дивитись бренд»", () => {
    const { lead } = heroSlidesWithLead(
      brands,
      items,
      "Lileya",
      t.brandOfWeek,
      t.viewBrand,
    );
    expect(lead).not.toBeNull();
    expect(lead?.logo).toBe("https://img.example/lileya-logo.png");
    const html = renderToString(
      <MemoryRouter>
        <BrandBannerSlideView slide={lead!} />
      </MemoryRouter>,
    );
    expect(html).toContain(`>${t.brandOfWeek}<`);
    expect(html).toContain(`alt="${t.brandOfWeekLogo("Lileya")}"`);
    expect(html).toContain(`>${t.viewBrand}<`);
    expect(html).toContain('href="/?brand=lileya"');
    // The accessible name starts with the visible words.
    expect(html).toContain(`aria-label="${t.viewBrand} Lileya"`);
  });
});

const cabinet: CabinetRewards = {
  tier: "NEW",
  feedBoost: 1.3,
  newBrandUntil: "2027-01-20T10:00:00Z",
  nextTier: { tier: "SILVER", orders: 16, ordersNeeded: 20, ordersMissing: 4 },
  badges: [
    {
      badge: "BUYERS_FAVORITE",
      earned: false,
      revoked: false,
      value: 4.8,
      target: 4.5,
      sample: 7,
      minSample: 10,
      missing: 3,
    },
    {
      badge: "FAST_SHIPPING",
      earned: true,
      revoked: false,
      value: 0.95,
      target: 0.9,
      sample: 12,
      minSample: 10,
      missing: 0,
    },
    {
      badge: "FAST_REPLIES",
      earned: false,
      revoked: true,
      revokedUntil: "2027-02-10T10:00:00Z",
      value: 3,
      target: 24,
      sample: 8,
      minSample: 5,
      missing: 0,
    },
    {
      badge: "FEW_RETURNS",
      earned: false,
      revoked: false,
      value: 0.08,
      target: 0.05,
      sample: 25,
      minSample: 20,
      missing: 15,
    },
  ],
  brandOfWeek: {
    current: false,
    eligible: true,
    orders: 3,
    items: 4,
    leaderOrders: 5,
    ordersMissing: 3,
    itemsMissing: 1,
    minItems: 5,
    weekEndsAt: "2027-01-24T22:00:00Z",
  },
  history: [
    {
      startsAt: "2027-01-11T22:00:00Z",
      endsAt: "2027-01-16T22:00:00Z",
      revoked: false,
    },
  ],
};

describe("«Нагороди» of the brand cabinet", () => {
  it("the level, the bars with «ще …», the history and the coming commission discount", () => {
    const html = renderToString(
      <MemoryRouter>
        <BrandRewardsView rewards={cabinet} />
      </MemoryRouter>,
    );
    expect(html).toContain(t.tiers.NEW);
    expect(html).toContain("ще 4 продажі");
    expect(html).toContain("ще 3 відгуки");
    expect(html).toContain("ще 15 речей без повернення");
    expect(html).toContain("ще 3 продажі, щоб обійти лідера");
    expect(html).toContain(t.historyItem("12–17.01"));
    expect(html).toContain(t.soon);
    expect(html).toContain('href="/brand/rewards/how"');
    // Bars are progress bars (0–100) with their «ще …» as the value text.
    expect(html).toMatch(/role="progressbar"[^>]*aria-valuenow="80"/);
    expect(html.match(/role="progressbar"/g)?.length).toBeGreaterThanOrEqual(5);
    // An earned badge, a removed one with its date.
    expect(html).toContain(`>${t.earned}<`);
    expect(html).toContain(t.revoked("10 лютого"));
    // No dark fills: no black background anywhere in the page's markup.
    expect(html).not.toContain("background:#000");
  });

  it("the bars: the sample first, then the value; never full before the badge is earned", () => {
    expect(badgeBar(cabinet.badges[0]!).share).toBeCloseTo(0.7);
    expect(badgeBar(cabinet.badges[1]!)).toEqual({
      share: 1,
      line: null,
      done: true,
    });
    // Returns: lower is better (5 % of 8 %).
    expect(badgeBar(cabinet.badges[3]!).share).toBeCloseTo(0.625);
    expect(tierBar(cabinet.nextTier!).share).toBeCloseTo(0.8);
    const week = weekBars(cabinet.brandOfWeek);
    expect(week.orders.share).toBeCloseTo(0.5);
    expect(week.items.line).toBe("ще 1 річ у замовленнях (мінімум 5)");
  });

  it("a week of the history: «12–17.01», across two months «29.12–03.01»", () => {
    expect(
      weekRange("2027-01-11T22:00:00Z", "2027-01-16T22:00:00Z", "UA"),
    ).toBe("12–17.01");
    expect(
      weekRange("2026-12-28T22:00:00Z", "2027-01-02T22:00:00Z", "UA"),
    ).toBe("29.12–03.01");
  });

  it("«Як це працює»: the open rules of the week, the badges and the levels", () => {
    const html = renderToString(
      <MemoryRouter>
        <BrandRewardsHowView />
      </MemoryRouter>,
    );
    for (const rule of [...t.howWeek, ...t.howLevels, ...t.howCounts])
      expect(html).toContain(rule.replace(/'/g, "&#x27;"));
    for (const hint of Object.values(t.badgeHints))
      expect(html).toContain(hint);
    expect(html).toContain('href="/brand/rewards"');
  });
});

describe("«Нагороди» of the administrator", () => {
  const admin: AdminRewards = {
    brandOfWeek: {
      brandId: "b1",
      brandName: "Lileya",
      startsAt: "2027-01-11T22:00:00Z",
      endsAt: "2027-01-16T22:00:00Z",
      completedOrders: 7,
      items: 9,
      amountUah: 12400,
      reviews: 2,
    },
    brands: [
      {
        brandId: "b1",
        brandName: "Lileya",
        tier: "SILVER",
        badges: ["FAST_SHIPPING"],
        feedBoost: 1.1,
        numbers: {
          completedOrders90d: 22,
          verifiedReviews: 4,
          ratingAverage: 4.75,
          shippedFast: 10,
          shippingSample: 10,
          replyMedianHours: null,
          replySample: 0,
          returnedItems90d: 0,
          soldItems90d: 30,
        },
        revocations: [
          {
            reward: "FEW_RETURNS",
            reason: "Підозрілі повернення",
            createdAt: "2027-01-12T10:00:00Z",
            until: "2027-02-11T10:00:00Z",
          },
        ],
      },
      {
        brandId: "b2",
        brandName: "Bevza",
        tier: "NEW",
        badges: [],
        feedBoost: 1,
        numbers: {
          completedOrders90d: 1,
          verifiedReviews: 0,
          ratingAverage: null,
          shippedFast: 0,
          shippingSample: 0,
          replyMedianHours: null,
          replySample: 0,
          returnedItems90d: 0,
          soldItems90d: 1,
        },
        revocations: [],
      },
    ],
  };

  it("the current «Бренд тижня», every brand's awards and the active removals", () => {
    const html = renderToString(<AdminRewardsView rewards={admin} />);
    expect(html).toContain(t.adminWeek);
    expect(html).toContain("Lileya");
    expect(html).toContain("12–17.01");
    expect(html).toContain('data-award="SILVER"');
    expect(html).toContain('data-award="FAST_SHIPPING"');
    expect(html).toContain("Підозрілі повернення");
    expect(html).toContain(t.adminNoBadges);
    // «Зняти» only where there is something to remove.
    expect(html.match(new RegExp(`>${t.adminRevoke}<`, "g"))).toHaveLength(1);
  });

  it("what can be removed: «Бренд тижня» now, the level above NEW, the badges", () => {
    expect(removableRewards(admin.brands[0]!, admin)).toEqual([
      "BRAND_OF_WEEK",
      "TIER",
      "FAST_SHIPPING",
    ]);
    expect(removableRewards(admin.brands[1]!, admin)).toEqual([]);
  });
});
