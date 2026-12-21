import { describe, expect, it, vi } from "vitest";
import { readFileSync } from "node:fs";
import { renderToString } from "react-dom/server";
import type { PurchasedItem } from "../../api/types";
import { reviewTexts as t } from "../../shared/messages";
import {
  PurchaseReviewsView,
  ReviewPromptView,
  purchaseAnchor,
} from "./OrderReviews";

function purchase(over: Partial<PurchasedItem> = {}): PurchasedItem {
  return {
    orderItemId: "oi1",
    orderNumber: "FUL-2026-000000001",
    productId: "p1",
    productName: "Светр оверсайз",
    photoUrl: "https://cdn.example.com/p.jpg",
    sizeLabel: "M",
    deliveredAt: "2026-12-15T10:00:00Z",
    rating: null,
    ...over,
  };
}

const html = (node: Parameters<typeof renderToString>[0]) =>
  renderToString(node).replaceAll("<!-- -->", "");

describe("«Мої замовлення»: reviews of the received items", () => {
  it("a received line without a review: «Залишити відгук»", () => {
    const out = html(
      <PurchaseReviewsView items={[purchase()]} onOpen={() => {}} />,
    );
    expect(out).toContain(`id="${purchaseAnchor("oi1")}"`);
    expect(out).toContain("Светр оверсайз");
    expect(out).toContain("Розмір: M");
    expect(out).toContain(">Залишити відгук</button>");
    expect(out).toContain('aria-label="Залишити відгук на «Светр оверсайз»"');
    expect(out).not.toContain("Ваш відгук");
  });

  it("after the review: «Ваш відгук ★★★★☆» with «Змінити»", () => {
    const out = html(
      <PurchaseReviewsView
        items={[purchase({ rating: 4 })]}
        onOpen={() => {}}
      />,
    );
    expect(out).toContain("Ваш відгук");
    expect(out).toContain('aria-label="4 з 5"');
    expect(out).toMatch(
      /(?:<svg[^>]*data-fill="1"[\s\S]*?<\/svg>){4}<svg[^>]*data-fill="0"/,
    );
    expect(out).toContain(">Змінити</button>");
    expect(out).not.toContain("Залишити відгук");
  });

  it("the buttons open the line's review form", () => {
    const onOpen = vi.fn();
    const item = purchase();
    const tree = PurchaseReviewsView({ items: [item], onOpen });
    const li = (
      tree?.props as { children: { props: { children: unknown[] } }[] }
    ).children[0];
    const button = li?.props.children[2] as { props: { onClick: () => void } };
    button.props.onClick();
    expect(onOpen).toHaveBeenCalledWith(item);
  });

  it("nothing for an order not received yet (no received lines)", () => {
    expect(html(<PurchaseReviewsView items={[]} onOpen={() => {}} />)).toBe("");
  });

  it("the prompt above the orders: the text, how many and a link to the first line", () => {
    const out = html(
      <ReviewPromptView
        toReview={[purchase(), purchase({ orderItemId: "oi2" })]}
      />,
    );
    expect(out).toContain(
      "Оціни нещодавні покупки — це допоможе іншим з розміром",
    );
    expect(out).toContain("2 речі чекають на оцінку");
    expect(out).toContain(`href="#${purchaseAnchor("oi1")}"`);
    expect(out).toContain(`${t.promptLink} →`);
    expect(html(<ReviewPromptView toReview={[]} />)).toBe("");
  });

  it("is on «Мої замовлення» (the prompt and each order's lines); colours are tokens", () => {
    const page = readFileSync(
      new URL("./MyOrdersPage.tsx", import.meta.url),
      "utf8",
    );
    expect(page).toContain("<ReviewPromptView");
    expect(page).toContain("orderPurchases(order.number");
    const css = readFileSync(
      new URL("./OrderReviews.module.css", import.meta.url),
      "utf8",
    );
    expect(css).not.toMatch(/#[0-9a-f]{3,8}\b|rgb\(/i);
  });
});
