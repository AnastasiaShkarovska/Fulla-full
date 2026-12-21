import { describe, expect, it, vi } from "vitest";
import { isValidElement, type ReactElement, type ReactNode } from "react";
import { renderToString } from "react-dom/server";
import { MemoryRouter } from "react-router";
import type { BrandReview } from "../../api/types";
import { cabinetReviewTexts as t } from "../../shared/messages";
import { insightText, timeAgo } from "../../shared/reviews/reviewLogic";
import { brandReviewsPath } from "../../shared/reviews/reviewsApi";
import {
  FilterChips,
  InsightsBlock,
  ProductRatingView,
  ReviewCardView,
  ReviewsNavLabel,
  StatsTiles,
  brandReviewsHref,
  parseFilter,
  unseenIds,
  type ReviewCardViewProps,
} from "./BrandReviewsPage";

type AnyProps = Record<string, unknown> & { children?: ReactNode };

function elements(node: ReactNode): ReactElement<AnyProps>[] {
  if (Array.isArray(node)) return node.flatMap(elements);
  if (!isValidElement<AnyProps>(node)) return [];
  return [node, ...elements(node.props.children)];
}

const NOW = Date.parse("2026-12-12T12:00:00Z");

function review(over: Partial<BrandReview> = {}): BrandReview {
  return {
    id: "r1",
    productId: "p1",
    productName: "Светр оверсайз",
    productPhotoUrl: "https://cdn.example.com/p.jpg",
    author: "Олена",
    rating: 2,
    text: "Маломірить, обміняла",
    sizeLabel: "M",
    fit: "RUNS_SMALL",
    verifiedPurchase: true,
    createdAt: "2026-12-12T10:00:00Z",
    updatedAt: "2026-12-12T10:00:00Z",
    isNew: true,
    brandReply: null,
    brandRepliedAt: null,
    ...over,
  };
}

function card(over: Partial<ReviewCardViewProps> = {}) {
  const props: ReviewCardViewProps = {
    review: review(),
    now: NOW,
    draft: null,
    busy: false,
    error: null,
    menuOpen: false,
    onDraft: vi.fn(),
    onSend: vi.fn(),
    onRemoveReply: vi.fn(),
    onMenu: vi.fn(),
    onReport: vi.fn(),
    ...over,
  };
  const html = renderToString(
    <MemoryRouter>
      <ReviewCardView {...props} />
    </MemoryRouter>,
  );
  const all = elements(ReviewCardView(props));
  const button = (text: string) => {
    const found = all.find(
      (el) => el.type === "button" && el.props.children === text,
    );
    if (!found) throw new Error(`no button «${text}»`);
    return found;
  };
  return { props, html, all, button };
}

describe("the cabinet's reviews: tiles and filters", () => {
  it("three tiles: the average, new, without a reply", () => {
    const out = renderToString(
      <StatsTiles stats={{ average: 4.6, count: 12, new: 3, unanswered: 5 }} />,
    );
    expect(out).toContain("Середня оцінка");
    expect(out).toContain("4.6");
    expect(out).toContain("Нових");
    expect(out).toContain(">3<");
    expect(out).toContain("Без відповіді");
    expect(out).toContain(">5<");
    expect(renderToString(<StatsTiles stats={null} />)).toContain("—");
  });

  it("«Усі / Нові / Без відповіді / 1–3 ★», the chosen one pressed", () => {
    const onFilter = vi.fn();
    const out = renderToString(
      <FilterChips filter="low" onFilter={onFilter} />,
    );
    for (const label of ["Усі", "Нові", "Без відповіді", "1–3 ★"])
      expect(out).toContain(label);
    expect(out).toMatch(/aria-pressed="true"[^>]*>1–3 ★/);
    const unanswered = elements(FilterChips({ filter: "all", onFilter })).find(
      (el) => el.props.children === "Без відповіді",
    );
    (unanswered?.props.onClick as () => void)();
    expect(onFilter).toHaveBeenCalledWith("unanswered");
  });

  it("the filter and the product live in the address and go to the server", () => {
    expect(parseFilter(new URLSearchParams("filter=new"))).toBe("new");
    expect(parseFilter(new URLSearchParams("filter=bogus"))).toBe("all");
    expect(brandReviewsHref("all", "p1")).toBe("/brand/reviews?productId=p1");
    expect(brandReviewsHref("unanswered", null)).toBe(
      "/brand/reviews?filter=unanswered",
    );
    expect(brandReviewsPath("low", "p1", "20")).toBe(
      "/api/brand/reviews?filter=low&productId=p1&cursor=20",
    );
    expect(brandReviewsPath()).toBe("/api/brand/reviews");
  });
});

describe("one review in the cabinet", () => {
  it("thumbnail, product link, buyer, stars, size and fit, «2 год тому», «нове», text", () => {
    const { html } = card();
    expect(html).toContain('src="https://cdn.example.com/p.jpg"');
    expect(html).toContain('href="/brand/products/p1"');
    expect(html).toContain("Светр оверсайз");
    expect(html).toContain("Олена");
    expect(html).toContain('aria-label="2 з 5"');
    expect(html).toContain("Розмір: M · Маломірить");
    expect(html).toContain("2 год тому");
    expect(html).toContain(">нове<");
    expect(html).toContain("Маломірить, обміняла");
    expect(card({ review: review({ isNew: false }) }).html).not.toContain(
      ">нове<",
    );
  });

  it("without a reply: «Відповісти…» and «Надіслати» (off while empty)", () => {
    const { html, all } = card();
    expect(html).toContain('placeholder="Відповісти…"');
    const send = all.find(
      (el) => el.type === "button" && el.props.type === "submit",
    );
    expect(send?.props.disabled).toBe(true);
    const typed = card({ draft: "Дякуємо!" });
    const form = typed.all.find((el) => el.type === "form");
    (form?.props.onSubmit as (e: { preventDefault(): void }) => void)({
      preventDefault: () => {},
    });
    expect(typed.props.onSend).toHaveBeenCalled();
  });

  it("with a reply: the reply, «Редагувати» and «Прибрати»", () => {
    const answered = card({
      review: review({ brandReply: "Беріть на розмір більше" }),
    });
    expect(answered.html).toContain("Ваша відповідь");
    expect(answered.html).toContain("Беріть на розмір більше");
    expect(answered.html).not.toContain("Відповісти…");
    (answered.button("Редагувати").props.onClick as () => void)();
    expect(answered.props.onDraft).toHaveBeenCalledWith(
      "Беріть на розмір більше",
    );
    (answered.button("Прибрати").props.onClick as () => void)();
    expect(answered.props.onRemoveReply).toHaveBeenCalled();

    const editing = card({
      review: review({ brandReply: "Беріть на розмір більше" }),
      draft: "Беріть на розмір більше!",
    });
    expect(editing.html).toContain("Беріть на розмір більше!</textarea>");
    expect(editing.html).toContain("Скасувати");
    expect(editing.html).not.toContain("Прибрати");
  });

  it("«⋯» opens «Поскаржитися»", () => {
    const closed = card();
    expect(closed.html).not.toContain("Поскаржитися");
    (closed.button("⋯").props.onClick as () => void)();
    expect(closed.props.onMenu).toHaveBeenCalledWith(true);
    const open = card({ menuOpen: true });
    expect(open.html).toContain('role="menu"');
    (open.button("Поскаржитися").props.onClick as () => void)();
    expect(open.props.onReport).toHaveBeenCalled();
  });

  it("shows an error of the reply", () => {
    expect(card({ error: "Не вдалося" }).html).toContain(
      'role="alert">Не вдалося',
    );
  });
});

describe("hints, the menu badge and «нове»", () => {
  it("«Підказки» from insights", () => {
    const insight = {
      productId: "p1",
      name: "Светр оверсайз",
      fit: "RUNS_SMALL" as const,
      share: 0.4,
    };
    expect(insightText(insight)).toBe(
      "Светр оверсайз: 40% покупців кажуть «маломірить» — варто додати в опис «беріть на розмір більше»",
    );
    const out = renderToString(<InsightsBlock insights={[insight]} />);
    expect(out).toContain("Підказки");
    expect(out).toContain("40% покупців");
    expect(renderToString(<InsightsBlock insights={[]} />)).toBe("");
    expect(
      insightText({
        productId: "p2",
        name: "Штани",
        fit: "RUNS_LARGE",
        share: 0.67,
      }),
    ).toContain("67% покупців кажуть «великомірить»");
  });

  it("«Відгуки» with the number of new reviews", () => {
    const out = renderToString(<ReviewsNavLabel count={3} />);
    expect(out).toContain("Відгуки");
    expect(out).toContain(">3<");
    expect(out).toContain('aria-label="3 нові"');
    expect(renderToString(<ReviewsNavLabel count={0} />)).toBe("Відгуки");
    expect(renderToString(<ReviewsNavLabel count={150} />)).toContain("99+");
  });

  it("marks only the new reviews shown, once", () => {
    const list = [
      review(),
      review({ id: "r2", isNew: false }),
      review({ id: "r3" }),
    ];
    expect(unseenIds(list, new Set())).toEqual(["r1", "r3"]);
    expect(unseenIds(list, new Set(["r1"]))).toEqual(["r3"]);
  });

  it("«2 год тому» and the rest", () => {
    expect(timeAgo("2026-12-12T11:59:40Z", NOW)).toBe("щойно");
    expect(timeAgo("2026-12-12T11:48:00Z", NOW)).toBe("12 хв тому");
    expect(timeAgo("2026-12-12T10:00:00Z", NOW)).toBe("2 год тому");
    expect(timeAgo("2026-12-09T12:00:00Z", NOW)).toBe("3 дні тому");
  });
});

describe("the product page in the cabinet", () => {
  it("«★ 4.6 · 12 відгуків» → the product's reviews", () => {
    const out = renderToString(
      <MemoryRouter>
        <ProductRatingView
          productId="p1"
          stats={{ average: 4.6, count: 12, new: 0, unanswered: 1 }}
        />
      </MemoryRouter>,
    );
    expect(out).toContain("★ 4.6 · 12 відгуків");
    expect(out).toContain('href="/brand/reviews?productId=p1"');
    const none = renderToString(
      <MemoryRouter>
        <ProductRatingView
          productId="p1"
          stats={{ average: null, count: 0, new: 0, unanswered: 0 }}
        />
      </MemoryRouter>,
    );
    expect(none).toContain(t.productNoReviews);
  });
});
