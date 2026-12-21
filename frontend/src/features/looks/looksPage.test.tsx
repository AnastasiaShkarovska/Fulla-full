import { renderToString } from "react-dom/server";
import { MemoryRouter } from "react-router";
import { describe, expect, it } from "vitest";
import type { FeedCard } from "../../api/types";
import { LOOKS_HREF } from "../../shared/CatalogMenu/CatalogMenu";
import { lookHref } from "../../shared/CatalogMenu/catalogMenuRules";
import { COLLECTION_THEMES } from "../feed/feedRules";
import { lookTiles, LooksView } from "./LooksPage";
import { activeLooks, seasonOfUtc } from "./rotation";

let next = 0;
const card = (name: string, color: string, category: string): FeedCard => {
  next += 1;
  return {
    id: `l${next}`,
    name,
    brandName: `Brand ${next % 3}`,
    priceUah: 1000,
    photoUrl: `https://img.example/${next}.jpg`,
    productUrl: "https://b.example",
    brandStoreCities: [],
    category,
    colors: [{ name: color, hex: null }],
  } as FeedCard;
};
const CARDS = [
  ...Array.from({ length: 4 }, () => card("Сорочка", "бежевий", "shirts")),
  ...Array.from({ length: 4 }, () => card("Брюки", "чорний", "trousers")),
  ...Array.from({ length: 4 }, () => card("Джинси", "синій", "trousers")),
];
const DATE = new Date(Date.UTC(2027, 2, 2, 12));

function view(status: "pending" | "error" | "success", cards = CARDS) {
  return renderToString(
    <MemoryRouter>
      <LooksView
        status={status}
        tiles={lookTiles(cards, DATE)}
        onRetry={() => undefined}
      />
    </MemoryRouter>,
  );
}

describe("«Образи» (/looks)", () => {
  it("the menu's «Образи» leads here", () => {
    expect(LOOKS_HREF).toBe("/looks");
  });

  it("every active look, in the rotation's order, with its cover and its link", () => {
    const order = activeLooks(DATE, seasonOfUtc(DATE), CARDS).map((t) => t.key);
    expect(order.length).toBeGreaterThan(1);
    const html = view("success");
    const shown = [...html.matchAll(/data-look="([^"]+)"/g)].map((m) => m[1]);
    expect(shown).toEqual(order);
    expect(html).toMatch(/<h1[^>]*>Образи<\/h1>/);
    expect(html).toContain("Все в бежевому");
    expect(html).toContain('src="https://img.example/');
    const beige = COLLECTION_THEMES.find((t) => t.key === "beige")!;
    expect(html).toContain(
      `href="${lookHref(beige).replaceAll("&", "&amp;")}"`,
    );
  });

  it("a look picked by words only goes to the search for its first word", () => {
    const denim = COLLECTION_THEMES.find((t) => t.key === "denim")!;
    expect(lookHref(denim)).toBe(`/search?q=${encodeURIComponent("денім")}`);
  });

  it("no look with enough things: the empty state with the catalogue link", () => {
    const html = view("success", CARDS.slice(0, 2));
    expect(html).toContain("Зараз образів немає");
    expect(html).toMatch(/<a[^>]*href="\/"[^>]*>Перейти в каталог<\/a>/);
  });

  it("loading and error states", () => {
    expect(view("pending")).toContain("Збираємо образи…");
    expect(view("error")).toContain("Не вдалося завантажити образи");
  });
});
