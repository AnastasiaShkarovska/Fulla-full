import { renderToString } from "react-dom/server";
import { MemoryRouter } from "react-router";
import { describe, expect, it } from "vitest";
import { routes } from "../../routes";
import { sellTexts as t } from "../../shared/messages";
import {
  demoCards,
  SellPage,
  SellPageView,
  type DemoCard,
  type SellPageViewProps,
} from "./SellPage";

// /sell: «Продавати на FULLA», the page for brands.

function card(id: string, brandName: string): DemoCard {
  return {
    id,
    name: `Річ ${id}`,
    brandName,
    priceUah: 2400,
    photoUrl: `https://example.com/${id}.jpg`,
  };
}

const CARDS = ["p1", "p2", "p3", "p4", "p5", "p6"].map((id) => card(id, id));

function html(props: Partial<SellPageViewProps> = {}): string {
  return renderToString(
    <MemoryRouter>
      <SellPageView cards={CARDS} {...props} />
    </MemoryRouter>,
  )
    .replace(/&#x27;/g, "'")
    .replace(/<!-- -->/g, "");
}

describe("/sell", () => {
  it("is a lazy route that loads the page", async () => {
    const pages = routes[0]?.children?.[0]?.children ?? [];
    const route = pages.find((item) => item.path === "/sell");
    const loaded = await (
      route!.lazy as () => Promise<{ Component: unknown }>
    )();
    expect(loaded.Component).toBe(SellPage);
  });

  it("shows every section: one h1, then the h2 in order", () => {
    const out = html();
    expect(out.match(/<h1/g)).toHaveLength(1);
    expect(out).toContain(t.title);
    const h2 = [...out.matchAll(/<h2[^>]*>(.*?)<\/h2>/g)].map((m) => m[1]);
    expect(h2).toEqual([t.howTitle, t.dutiesTitle, t.faqTitle, t.finalTitle]);
    for (const step of t.steps) {
      expect(out).toContain(step.title);
      expect(out).toContain(step.text);
    }
    for (const text of [
      ...t.facts,
      ...t.duties.fulla.items,
      ...t.duties.brand.items,
    ]) {
      expect(out).toContain(text);
    }
    expect(out).toMatch(/<meta name="description" content="[^"]+"/);
  });

  it("both buttons lead to /login?tab=brand, «Як це працює» to #how", () => {
    const out = html();
    const ctas = [
      ...out.matchAll(/<a[^>]*href="\/login\?tab=brand"[^>]*>(.*?)<\/a>/g),
    ];
    expect(ctas).toHaveLength(2);
    for (const cta of ctas) expect(cta[1]).toContain(t.cta);
    expect(out).toContain('href="#how"');
    expect(out).toContain('id="how"');
  });

  it("the questions are closed at first", () => {
    const details = html().match(/<details[^>]*>/g);
    expect(details).toHaveLength(t.faq.length);
    for (const tag of details!) expect(tag).not.toContain("open");
  });

  it("the pictures show the products, or the hedgehog without them", () => {
    const out = html();
    for (const { photoUrl } of CARDS)
      expect(out).toContain(`src="${photoUrl}"`);
    expect(out).toMatch(/class="[^"]*fan[^"]*" aria-hidden="true"/);
    const empty = html({ cards: [] });
    expect(empty).not.toContain("example.com");
    expect(empty).toContain(t.demo.productName);
  });

  it("demoCards: every brand once first, no broken or unsafe photos", () => {
    const unsafe = { ...card("x", "X"), photoUrl: "http://example.com/x.jpg" };
    const items = [
      card("a1", "A"),
      card("a2", "A"),
      unsafe,
      card("b1", "B"),
      card("c1", "C"),
    ];
    const ids = demoCards(items, new Set(["c1"])).map((item) => item.id);
    expect(ids).toEqual(["a1", "b1", "a2"]);
  });
});
