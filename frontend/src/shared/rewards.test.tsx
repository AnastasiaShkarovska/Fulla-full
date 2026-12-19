import { describe, expect, it } from "vitest";
import { renderToString } from "react-dom/server";
import { MemoryRouter } from "react-router";
import type { BrandSummary, FeedCard, PublicRewards } from "../api/types";
import { HeroCarouselView } from "../features/catalog/HeroCarousel";
import { heroSlidesWithLead } from "../features/catalog/heroSlides";
import { NO_SCORES } from "../features/feed/brandAffinity";
import { NO_POPULARITY } from "../features/feed/freshness";
import { cardWeight, type RankContext } from "../features/feed/smartDeck";
import { EMPTY_MEMORY } from "../features/feed/swipeMemory";
import { catalogTexts } from "./messages";
import { feedBoosts, MAX_FEED_BOOST } from "./rewards";
import { EMPTY_STYLE } from "./style/stylePreferences";

/** ADR-0037 on the client: the feed's soft boost and «Бренд тижня» as the hero's first slide. */

const rewards: PublicRewards = {
  brandOfWeek: {
    brandName: "Lileya",
    startsAt: "2026-12-13T22:00:00Z",
    endsAt: "2026-12-18T22:00:00Z",
  },
  brands: [
    {
      brandName: "Lileya",
      tier: "GOLD",
      badges: ["FAST_SHIPPING"],
      feedBoost: 1.2,
      newBrand: false,
    },
    {
      brandName: "Gunia Project",
      tier: "NEW",
      badges: [],
      feedBoost: 1.3,
      newBrand: true,
    },
    {
      brandName: "Bevza",
      tier: "NEW",
      badges: ["FEW_RETURNS"],
      feedBoost: 1,
      newBrand: false,
    },
    {
      brandName: "Broken",
      tier: "GOLD",
      badges: [],
      feedBoost: 9,
      newBrand: true,
    },
  ],
};

function card(id: string, brandName: string): FeedCard {
  return {
    id,
    name: `Річ ${id}`,
    brandName,
    priceUah: 1000,
    photoUrl: `https://cdn.example.com/${id}.jpg`,
    productUrl: `https://brand.example.com/${id}`,
    brandStoreCities: [],
  };
}

function context(brandBoosts?: ReadonlyMap<string, number>): RankContext {
  return {
    now: Date.parse("2026-12-18T10:00:00Z"),
    scores: NO_SCORES,
    prefs: EMPTY_STYLE,
    seasonal: { season: "WINTER", weather: null, rain: false },
    popularity: NO_POPULARITY,
    memory: { ...EMPTY_MEMORY, decisions: 100 },
    brandBoosts,
  };
}

describe("the feed boost of brand rewards", () => {
  it("maps brands by key and leaves out the neutral ones", () => {
    const boosts = feedBoosts(rewards);
    expect(boosts.get("lileya")).toBe(1.2);
    expect(boosts.get("gunia project")).toBe(1.3);
    expect(boosts.has("bevza")).toBe(false);
    // A wrong answer never boosts more than the rules allow.
    expect(boosts.get("broken")).toBe(MAX_FEED_BOOST);
    expect(feedBoosts(undefined).size).toBe(0);
  });

  it("multiplies the card's weight softly, after everything else", () => {
    const boosts = feedBoosts(rewards);
    const plain = cardWeight(card("a", "Lileya"), context()).weight;
    const boosted = cardWeight(card("a", "Lileya"), context(boosts)).weight;
    expect(boosted).toBeCloseTo(plain * 1.2);
    const other = card("b", "Невідомий");
    expect(cardWeight(other, context(boosts)).weight).toBeCloseTo(
      cardWeight(other, context()).weight,
    );
  });
});

function brand(name: string, productCount: number): BrandSummary {
  return {
    key: name.toLocaleLowerCase("uk"),
    name,
    logoUrl: null,
    productCount,
  };
}

const brands = [brand("Bevza", 30), brand("Lileya", 5), brand("Gunia", 10)];
const items = [
  ...["b1", "b2", "b3"].map((id) => card(id, "Bevza")),
  card("l1", "Lileya"),
  ...["g1", "g2"].map((id) => card(id, "Gunia")),
];

describe("«Бренд тижня» in the hero carousel", () => {
  it("leads with the winner and leaves it out of the other slides", () => {
    const { lead, brands: rest } = heroSlidesWithLead(
      brands,
      items,
      "Lileya",
      catalogTexts.brandOfWeek,
    );
    expect(lead?.label).toBe("Lileya");
    expect(lead?.ribbon).toBe(catalogTexts.brandOfWeek);
    expect(lead?.eagerPhoto).toBe(true);
    expect(rest.map((slide) => slide.label)).toEqual(["Bevza", "Gunia"]);
  });

  it("stays as before without a winner or when it has no photo in the feed", () => {
    expect(heroSlidesWithLead(brands, items, null, "x").lead).toBeNull();
    const none = heroSlidesWithLead(brands, items, "Нема", "x");
    expect(none.lead).toBeNull();
    expect(none.brands.map((slide) => slide.label)).toEqual([
      "Bevza",
      "Gunia",
      "Lileya",
    ]);
  });

  it("puts the winner's slide before the hedgehog", () => {
    const { lead, brands: rest } = heroSlidesWithLead(
      brands,
      items,
      "Lileya",
      catalogTexts.brandOfWeek,
    );
    const html = renderToString(
      <MemoryRouter>
        <HeroCarouselView hedgehog={<p>Їжачок</p>} lead={lead} brands={rest} />
      </MemoryRouter>,
    );
    const first = html.indexOf('data-hero-slide="1"');
    const hedgehog = html.indexOf('data-hero-slide="2"');
    expect(first).toBeGreaterThan(-1);
    expect(html.slice(first, hedgehog)).toContain(catalogTexts.brandOfWeek);
    expect(html.slice(first, hedgehog)).toContain("Lileya");
    expect(html.slice(hedgehog)).toMatch(/data-hedgehog=""[^>]*>[\s\S]*Їжачок/);
  });
});
