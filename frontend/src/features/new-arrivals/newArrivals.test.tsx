import { renderToString } from "react-dom/server";
import { MemoryRouter } from "react-router";
import { describe, expect, it } from "vitest";
import type { BrandCard, FeedCard, SearchPageResponse } from "../../api/types";
import { NewArrivalBadge } from "../cabinet-products/BrandProductsPage";
import * as en from "../../shared/messages.en";
import * as uk from "../../shared/messages.uk";
import {
  groupNewArrivals,
  isNewArrivalsView,
  newArrivalGroup,
  newUntilLabel,
} from "../../shared/newArrivals";
import { newArrivalsQuery, NewArrivalsView } from "./NewArrivalsPage";

const DAY = 24 * 60 * 60 * 1000;
const NOW = Date.parse("2027-01-20T12:00:00Z");
const ago = (days: number) => new Date(NOW - days * DAY).toISOString();

/** A card first published `days` ago, as GET /api/search?new=true sends it (14-day rule). */
const card = (id: string, days: number): FeedCard => ({
  id,
  name: `Річ ${id}`,
  brandName: "MINT",
  priceUah: 1200,
  photoUrl: `https://img.example/${id}.jpg`,
  productUrl: `https://brand.example/${id}`,
  publishedAt: ago(days),
  firstPublishedAt: ago(days),
  isNew: days < 14,
  newUntil: ago(days - 14),
});

const response = (
  items: FeedCard[],
  newWindowDays: number,
): SearchPageResponse => ({
  items,
  page: 1,
  pageSize: 36,
  totalItems: items.length,
  totalPages: items.length === 0 ? 0 : 1,
  facets: { brands: [], categories: [], sizes: [], colors: [], price: null },
  newWindowDays,
});

function view(data: SearchPageResponse | undefined, status = "success") {
  return renderToString(
    <MemoryRouter initialEntries={["/categories?new=true"]}>
      <NewArrivalsView
        status={status as "success"}
        data={data}
        page={1}
        now={NOW}
        favoriteIds={new Set()}
        onRetry={() => undefined}
        onOpenProduct={() => undefined}
      />
    </MemoryRouter>,
  );
}

describe("«Новинки»: the URL (ADR-0036)", () => {
  it("?new=true is the new arrivals view; ?sort=newest is only an order", () => {
    expect(isNewArrivalsView(new URLSearchParams("new=true"))).toBe(true);
    expect(isNewArrivalsView(new URLSearchParams("new=1"))).toBe(true);
    expect(isNewArrivalsView(new URLSearchParams("sort=newest"))).toBe(false);
    expect(isNewArrivalsView(new URLSearchParams(""))).toBe(false);
  });

  it("asks the server for new=true with the menu's section and categories, never a window", () => {
    const query = newArrivalsQuery(
      new URLSearchParams(
        "gender=women&category=dresses&category=skirts&product=x",
      ),
      2,
    );
    expect(query.get("new")).toBe("true");
    expect(query.get("gender")).toBe("women");
    expect(query.getAll("category")).toEqual(["dresses", "skirts"]);
    expect(query.get("page")).toBe("2");
    expect(query.has("product")).toBe(false);
    expect(query.has("sort")).toBe(false);
  });
});

describe("«Новинки»: the week groups", () => {
  it("the last 7 days, the 7 before them, older in the widened month", () => {
    expect(newArrivalGroup(ago(0), NOW)).toBe("thisWeek");
    expect(newArrivalGroup(ago(6.9), NOW)).toBe("thisWeek");
    expect(newArrivalGroup(ago(7), NOW)).toBe("lastWeek");
    expect(newArrivalGroup(ago(13.9), NOW)).toBe("lastWeek");
    expect(newArrivalGroup(ago(14), NOW)).toBe("earlier");
    expect(newArrivalGroup(undefined, NOW)).toBe("earlier");
  });

  it("keeps the server's order inside each group and leaves empty groups out", () => {
    const groups = groupNewArrivals(
      [card("a", 1), card("b", 3), card("c", 9)],
      NOW,
    );
    expect(groups.map((g) => g.group)).toEqual(["thisWeek", "lastWeek"]);
    expect(groups[0]!.cards.map((c) => c.id)).toEqual(["a", "b"]);
  });
});

describe("«Новинки»: the page", () => {
  it("14 days: the title, «за останні 14 днів», «Цього тижня» and «Минулого тижня»", () => {
    const items = Array.from({ length: 12 }, (_, i) => card(`n${i}`, i));
    const html = view(response(items, 14));
    expect(html).toMatch(/<h1[^>]*>Новинки/);
    expect(html).toContain(
      "Речі, що з&#x27;явились на FULLA за останні 14 днів · оновлюється щодня",
    );
    expect(html).toContain(">Цього тижня</h2>");
    expect(html).toContain(">Минулого тижня</h2>");
    expect(html).not.toContain("Раніше цього місяця");
  });

  it("widened to 30 days (fewer than 12 new): «за останній місяць»", () => {
    const html = view(response([card("a", 2), card("b", 20)], 30));
    expect(html).toContain(
      "Речі, що з&#x27;явились на FULLA за останній місяць · оновлюється щодня",
    );
    expect(html).toContain(">Цього тижня</h2>");
    expect(html).toContain(">Раніше цього місяця</h2>");
    expect(html).not.toContain("за останні 14");
  });

  it("nothing new at all: the empty state with a link to the catalogue", () => {
    const html = view(response([], 30));
    expect(html).toContain("Поки що нових речей немає");
    expect(html).toMatch(/<a[^>]*href="\/"[^>]*>Перейти в каталог<\/a>/);
    expect(html).not.toContain("<h2");
  });

  it("while loading: no caption and no empty state", () => {
    const html = view(undefined, "pending");
    expect(html).toMatch(/<h1[^>]*>Новинки/);
    expect(html).not.toContain("оновлюється щодня");
    expect(html).not.toContain("Поки що нових речей немає");
  });

  it("the texts exist in English too, with the same shape", () => {
    expect(en.newArrivalsTexts.subtitle(14)).toBe(
      "Things that arrived on FULLA in the last 14 days · updated daily",
    );
    expect(en.newArrivalsTexts.subtitle(30)).toContain("last month");
    expect(Object.keys(en.newArrivalsTexts.groups)).toEqual(
      Object.keys(uk.newArrivalsTexts.groups),
    );
    expect(en.newArrivalsTexts.badgeUntil("24.01")).toBe("New until 24.01");
  });
});

describe("the brand cabinet: «Новинка до ДД.ММ»", () => {
  const brandCard = (extra: Partial<BrandCard>): BrandCard => ({
    id: "c1",
    name: "Сукня",
    brandName: "MINT",
    priceUah: 1200,
    photoUrl: "https://img.example/c1.jpg",
    productUrl: "https://brand.example/c1",
    photoImageId: null,
    status: "PUBLISHED",
    publishedAt: "2027-01-10T08:00:00Z",
    createdAt: "2027-01-10T08:00:00Z",
    ...extra,
  });

  it("«до» is the Kyiv date of newUntil", () => {
    expect(newUntilLabel("2027-01-24T08:00:00Z")).toBe("24.01");
    // 23:30 UTC is already the next day in Kyiv.
    expect(newUntilLabel("2027-01-24T23:30:00Z")).toBe("25.01");
    expect(newUntilLabel(undefined)).toBeNull();
  });

  it("a Published new card shows the badge with the server's days in its hint", () => {
    const html = renderToString(
      <NewArrivalBadge
        card={brandCard({
          isNew: true,
          firstPublishedAt: "2027-01-10T08:00:00Z",
          newUntil: "2027-01-24T08:00:00Z",
        })}
      />,
    );
    expect(html).toContain(">Новинка до 24.01<");
    expect(html).toContain("14 днів від першої публікації");
  });

  it("no badge on a card that isn't new (a republish keeps it that way) or isn't Published", () => {
    const old = brandCard({
      isNew: false,
      firstPublishedAt: "2026-11-01T08:00:00Z",
      newUntil: "2026-11-15T08:00:00Z",
    });
    expect(renderToString(<NewArrivalBadge card={old} />)).toBe("");
    const draft = brandCard({
      status: "DRAFT",
      isNew: true,
      newUntil: "2027-01-24T08:00:00Z",
    });
    expect(renderToString(<NewArrivalBadge card={draft} />)).toBe("");
  });
});
