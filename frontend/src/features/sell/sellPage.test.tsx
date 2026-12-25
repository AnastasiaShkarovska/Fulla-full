import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { renderToString } from "react-dom/server";
import { MemoryRouter } from "react-router";
import { describe, expect, it } from "vitest";
import type { BrandSummary } from "../../api/types";
import { routes } from "../../routes";
import { sellTexts as t } from "../../shared/messages";
import { SellPage, SellPageView, type SellPageViewProps } from "./SellPage";

// /sell: «Продавати на FULLA», the page for brands.

const BRANDS: BrandSummary[] = [
  { key: "no-logo", name: "Без лого", logoUrl: null, productCount: 3 },
  {
    key: "gunia",
    name: "Gunia",
    logoUrl: "https://example.com/logo.png",
    productCount: 5,
  },
  { key: "empty", name: "Порожній", logoUrl: null, productCount: 0 },
];

function html(props: Partial<SellPageViewProps> = {}): string {
  return renderToString(
    <QueryClientProvider client={new QueryClient()}>
      <MemoryRouter>
        <SellPageView brands={BRANDS} card={null} {...props} />
      </MemoryRouter>
    </QueryClientProvider>,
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
    expect(out).toContain(t.titleStart);
    expect(out).toContain(t.titleGold);
    const h2 = [...out.matchAll(/<h2[^>]*>(.*?)<\/h2>/g)].map((m) => m[1]);
    expect(h2).toEqual([
      t.whyTitle,
      t.howTitle,
      t.termsTitle,
      t.brandsTitle,
      t.faqTitle,
      t.finalTitle,
    ]);
    for (const text of [...Object.values(t.why), ...t.steps, ...t.terms]) {
      expect(out).toContain(text.title);
      expect(out).toContain(text.text);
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
    expect(details).toHaveLength(5);
    for (const tag of details!) expect(tag).not.toContain("open");
  });

  it("«Вже з нами»: brands with products, logos first; hidden without brands", () => {
    const out = html();
    expect(out).not.toContain("Порожній");
    expect(out.indexOf("brand=gunia")).toBeGreaterThan(-1);
    expect(out.indexOf("brand=gunia")).toBeLessThan(
      out.indexOf("brand=no-logo"),
    );
    expect(html({ brands: [] })).not.toContain(t.brandsTitle);
  });

  it("the picture is hidden from screen readers and shows the product, or a placeholder", () => {
    const card = {
      id: "p1",
      name: "Сукня міді",
      priceUah: 2400,
      photoUrl: "https://example.com/p1.jpg",
    };
    const out = html({ card });
    expect(out).toMatch(/aria-hidden="true"[^>]*><div class="[^"]*phone/);
    expect(out).toContain('src="https://example.com/p1.jpg"');
    expect(out).toContain("Сукня міді");
    expect(out).toContain(t.demo.example);
    expect(html()).toContain(t.demo.productName);
  });
});
