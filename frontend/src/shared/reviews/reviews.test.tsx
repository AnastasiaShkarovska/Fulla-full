import { describe, expect, it, vi } from "vitest";
import { isValidElement, type ReactElement, type ReactNode } from "react";
import { renderToString } from "react-dom/server";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { MemoryRouter } from "react-router";
import { ApiError } from "../../api/client";
import type {
  FeedCard,
  PurchasedItem,
  Review,
  ReviewPage,
} from "../../api/types";
import { parseNextPath } from "../loginNext";
import { messages, reviewTexts as t } from "../messages";
import { OpenProductCard } from "../ProductCard/ProductCard";
import { AllReviewsView } from "./AllReviewsDialog";
import { CardReviews, CardReviewsView, cardReviewsKey } from "./CardReviews";
import { RatingBadge } from "./RatingBadge";
import {
  initialValues,
  ReviewFormView,
  serverErrors,
  type ReviewFormViewProps,
} from "./ReviewFormDialog";
import {
  EMPTY_REVIEW_FORM,
  cardReviewAction,
  fitChips,
  isLongReview,
  previewText,
  ratingForKey,
  reviewRequest,
  orderPurchases,
  sizeFitLine,
  validateReview,
} from "./reviewLogic";
import { reviewsPath } from "./reviewsApi";

type AnyProps = Record<string, unknown> & { children?: ReactNode };

/** All host elements of a hook-free component's tree, depth first. */
function elements(node: ReactNode): ReactElement<AnyProps>[] {
  if (Array.isArray(node)) return node.flatMap(elements);
  if (!isValidElement<AnyProps>(node)) return [];
  return [node, ...elements(node.props.children)];
}

function review(over: Partial<Review> = {}): Review {
  return {
    id: "r1",
    author: "Олена",
    rating: 4,
    text: "Теплий і мʼякий",
    sizeLabel: "S",
    fit: "TRUE_TO_SIZE",
    verifiedPurchase: true,
    createdAt: "2026-12-10T10:00:00Z",
    updatedAt: "2026-12-10T10:00:00Z",
    brandReply: null,
    brandRepliedAt: null,
    mine: false,
    ...over,
  };
}

function purchase(over: Partial<PurchasedItem> = {}): PurchasedItem {
  return {
    orderItemId: "oi1",
    orderNumber: "FUL-2026-000000001",
    productId: "p1",
    productName: "Светр оверсайз",
    photoUrl: null,
    sizeLabel: "M",
    deliveredAt: "2026-12-15T10:00:00Z",
    rating: null,
    ...over,
  };
}

function page(
  items: Review[],
  over: Partial<ReviewPage["summary"]> = {},
): ReviewPage {
  return {
    summary: {
      count: items.length,
      average: 4.6,
      fit: { TRUE_TO_SIZE: 5, RUNS_SMALL: 2, RUNS_LARGE: 0 },
      ...over,
    },
    items,
    nextCursor: null,
  };
}

const CARD: FeedCard = {
  id: "p1",
  name: "Светр оверсайз",
  brandName: "Lileya",
  priceUah: 2400,
  photoUrl: "https://cdn.example.com/p.jpg",
  productUrl: "https://shop.example.com/p",
  sizes: [
    { label: "S", available: true },
    { label: "M", available: false },
    { label: "S", available: true },
  ],
};

describe("the card's reviews block", () => {
  const html = (props: Partial<Parameters<typeof CardReviewsView>[0]> = {}) =>
    renderToString(
      <CardReviewsView
        page={page(
          [
            review(),
            review({
              id: "r2",
              author: null,
              verifiedPurchase: false,
              fit: null,
              sizeLabel: null,
            }),
            review({ id: "r3" }),
          ],
          { count: 12 },
        )}
        brandName="Lileya"
        action="write"
        onAll={() => {}}
        onWrite={() => {}}
        {...props}
      />,
    );

  it("«Відгуки · N» with «★ 4.6», the non-zero fit chips and the 2 newest reviews", () => {
    const out = html();
    expect(out).toContain("Відгуки · 12");
    expect(out).toContain("4.6");
    expect(out).toContain("В розмір · 5");
    expect(out).toContain("Маломірить · 2");
    expect(out).not.toContain("Великомірить");
    expect(out).toContain('data-review-id="r1"');
    expect(out).toContain('data-review-id="r2"');
    expect(out).not.toContain('data-review-id="r3"');
    expect(out).toContain("Усі відгуки →");
    expect(out).toContain("Залишити відгук");
  });

  it("each review: name or «Покупець», stars, «Розмір: S · В розмір», «✓ Покупка підтверджена»", () => {
    const out = html();
    expect(out).toContain("Олена");
    expect(out).toContain("Покупець");
    expect(out).toContain('aria-label="4 з 5"');
    // 5 soft stars: four gold, one empty (Star.tsx), no text stars.
    expect(out).not.toContain("★★★★");
    expect(out).toMatch(
      /aria-label="4 з 5">(?:<svg[^>]*data-fill="1"[\s\S]*?<\/svg>){4}<svg[^>]*data-fill="0"/,
    );
    expect(out).toContain("Розмір: S · В розмір");
    // Only the verified review has the mark: an olive tick (an icon) and the text.
    expect(out.match(/Покупка підтверджена/g)).toHaveLength(1);
    expect(out).toMatch(
      /data-verified=""[^>]*>\s*<svg[^>]*verifiedIcon[\s\S]*?<\/svg>Покупка підтверджена/,
    );
    expect(out).not.toContain("Купила на FULLA");
  });

  it("the brand's reply in a grey block «<BRAND>: …»", () => {
    const out = html({ page: page([review({ brandReply: "Дякуємо!" })]) });
    expect(out).toContain("Lileya:");
    expect(out).toContain("Дякуємо!");
  });

  it("a long text is folded with «Читати далі»", () => {
    const long = "слово ".repeat(80).trim();
    expect(isLongReview(long)).toBe(true);
    expect(previewText(long).endsWith("…")).toBe(true);
    expect(previewText(long).length).toBeLessThan(long.length);
    const out = html({ page: page([review({ text: long })]) });
    expect(out).toContain("Читати далі");
    expect(out).not.toContain(long);
  });

  it("«Редагувати мій відгук» for its author; no button for anybody who didn't receive the item", () => {
    expect(html({ action: "edit" })).toContain("Редагувати мій відгук");
    const none = html({ action: null });
    expect(none).not.toContain("Залишити відгук");
    expect(none).not.toContain("Редагувати мій відгук");
    const empty = html({
      page: page([], { count: 0, average: null }),
      action: null,
    });
    expect(empty).toContain(
      "Поки що немає відгуків. Відгук можуть залишити ті, хто купив цю річ.",
    );
    expect(empty).not.toContain("Будьте першими");
    // «Усі відгуки →» even with none: its window says there are none yet.
    expect(empty).toContain("Усі відгуки →");
    expect(empty).not.toContain("Залишити відгук");
  });

  it("«Залишити відгук» only for a buyer who received this product and has no review of it", () => {
    const received = [purchase({ productId: CARD.id })];
    expect(cardReviewAction(CARD.id, false, received)).toBe("write");
    expect(cardReviewAction(CARD.id, true, received)).toBe("edit");
    // A guest or a buyer who didn't buy it / hasn't received it (not in «що я можу оцінити»).
    expect(cardReviewAction(CARD.id, false, null)).toBeNull();
    expect(cardReviewAction(CARD.id, false, [])).toBeNull();
    expect(
      cardReviewAction(CARD.id, false, [purchase({ productId: "other" })]),
    ).toBeNull();
  });

  it("clicks, taps and keys inside never flip or swipe the card", () => {
    const tree = CardReviewsView({
      page: page([review()]),
      brandName: "Lileya",
      action: "write",
      onAll: () => {},
      onWrite: () => {},
    });
    const section = elements(tree)[0];
    expect(section?.type).toBe("section");
    expect(section?.props["data-no-flip"]).toBe("");
    expect(section?.props["data-no-swipe"]).toBe("");
    const event = { stopPropagation: vi.fn() };
    for (const handler of ["onClick", "onPointerDown", "onKeyDown"]) {
      (section?.props[handler] as (e: typeof event) => void)(event);
    }
    expect(event.stopPropagation).toHaveBeenCalledTimes(3);
  });

  it("is on the back of the open card only, and needs TanStack Query and the router", () => {
    // Without them (the card's own tests) nothing.
    expect(renderToString(<CardReviews card={CARD} />)).toBe("");
    const client = new QueryClient();
    client.setQueryData(cardReviewsKey(CARD.id), page([review()]));
    const back = renderToString(
      <QueryClientProvider client={client}>
        <MemoryRouter>
          <OpenProductCard card={CARD} />
        </MemoryRouter>
      </QueryClientProvider>,
    );
    expect(back).toContain("Відгуки · 1");
    // A guest: no «Залишити відгук» on the card.
    expect(back).not.toContain("Залишити відгук");
  });
});

describe("«★ 4.6 · 12» on the front", () => {
  it("only with reviews", () => {
    const out = renderToString(
      <RatingBadge card={{ reviewsCount: 12, ratingAverage: 4.6 }} />,
    );
    expect(out).toContain("4.6 · 12");
    expect(out).toContain('aria-label="Оцінка 4.6 з 5, 12 відгуків"');
    expect(renderToString(<RatingBadge card={{}} />)).toBe("");
    expect(
      renderToString(
        <RatingBadge card={{ reviewsCount: 0, ratingAverage: 4 }} />,
      ),
    ).toBe("");
  });

  it("next to the name of the open card", () => {
    const client = new QueryClient();
    const out = renderToString(
      <QueryClientProvider client={client}>
        <MemoryRouter>
          <OpenProductCard
            card={{ ...CARD, reviewsCount: 3, ratingAverage: 5 }}
          />
        </MemoryRouter>
      </QueryClientProvider>,
    );
    expect(out).toContain("5.0 · 3");
  });
});

describe("«Усі відгуки»", () => {
  const props = {
    titleId: "all",
    brandName: "Lileya",
    sort: "best" as const,
    reviews: [review(), review({ id: "r2", text: "x ".repeat(200).trim() })],
    status: "ready" as const,
    hasMore: true,
    loadingMore: false,
    onSort: vi.fn(),
    onMore: vi.fn(),
    onRetry: vi.fn(),
    onClose: vi.fn(),
  };

  it("three sorts, the chosen one pressed; every review whole; «Показати ще»", () => {
    const out = renderToString(<AllReviewsView {...props} />);
    expect(out).toContain("Нові");
    expect(out).toContain("Спершу кращі");
    expect(out).toContain("Спершу гірші");
    expect(out).toMatch(/aria-pressed="true"[^>]*>Спершу кращі/);
    expect(out).not.toContain("Читати далі");
    expect(out).toContain("Показати ще");
    expect(
      renderToString(<AllReviewsView {...props} hasMore={false} />),
    ).not.toContain("Показати ще");
  });

  it("the buttons call sort and more; it is a <dialog> that never flips the card", () => {
    const all = elements(AllReviewsView(props));
    expect(all[0]?.type).toBe("dialog");
    expect(all[0]?.props["data-no-swipe"]).toBe("");
    const button = (text: string) =>
      all.find((el) => el.type === "button" && el.props.children === text);
    (button("Спершу гірші")?.props.onClick as () => void)();
    expect(props.onSort).toHaveBeenCalledWith("worst");
    (button("Показати ще")?.props.onClick as () => void)();
    expect(props.onMore).toHaveBeenCalled();
  });

  it("loading and error states", () => {
    expect(
      renderToString(
        <AllReviewsView {...props} reviews={[]} status="loading" />,
      ),
    ).toContain(t.loading);
    expect(
      renderToString(<AllReviewsView {...props} reviews={[]} status="error" />),
    ).toContain(t.loadError);
  });

  it("asks the server for the chosen order and the next page", () => {
    expect(reviewsPath("p1")).toBe("/api/products/p1/reviews");
    expect(reviewsPath("p1", "worst", "10")).toBe(
      "/api/products/p1/reviews?sort=worst&cursor=10",
    );
  });
});

describe("the review form", () => {
  function form(over: Partial<ReviewFormViewProps> = {}) {
    const props: ReviewFormViewProps = {
      titleId: "f",
      values: { ...EMPTY_REVIEW_FORM, rating: 3, text: "Гарний" },
      errors: {},
      formError: null,
      purchasedSize: "M",
      editing: false,
      busy: null,
      confirmDelete: false,
      onChange: vi.fn(),
      onSubmit: vi.fn(),
      onDelete: vi.fn(),
      onClose: vi.fn(),
      ...over,
    };
    return { props, all: elements(ReviewFormView(props)) };
  }

  it("5 stars as a radiogroup with one tab stop: the chosen star", () => {
    const { all } = form();
    expect(all.some((el) => el.props.role === "radiogroup")).toBe(true);
    const stars = all.filter((el) => el.props.role === "radio");
    expect(stars).toHaveLength(5);
    expect(stars.map((s) => s.props["aria-checked"])).toEqual([
      false,
      false,
      true,
      false,
      false,
    ]);
    expect(stars.map((s) => s.props.tabIndex)).toEqual([-1, -1, 0, -1, -1]);
    // Before a choice the first star takes the tab.
    const fresh = form({ values: EMPTY_REVIEW_FORM }).all.filter(
      (el) => el.props.role === "radio",
    );
    expect(fresh.map((s) => s.props.tabIndex)).toEqual([0, -1, -1, -1, -1]);
  });

  it("the arrow keys, Home and End move the rating", () => {
    expect(ratingForKey(3, "ArrowRight")).toBe(4);
    expect(ratingForKey(3, "ArrowUp")).toBe(4);
    expect(ratingForKey(3, "ArrowLeft")).toBe(2);
    expect(ratingForKey(5, "ArrowRight")).toBe(1);
    expect(ratingForKey(1, "ArrowDown")).toBe(5);
    expect(ratingForKey(0, "ArrowRight")).toBe(1);
    expect(ratingForKey(2, "Home")).toBe(1);
    expect(ratingForKey(2, "End")).toBe(5);
    expect(ratingForKey(2, "Enter")).toBeNull();

    const { props, all } = form();
    const star = all.find((el) => el.props.role === "radio");
    const event = {
      key: "ArrowRight",
      preventDefault: vi.fn(),
      stopPropagation: vi.fn(),
    };
    (star?.props.onKeyDown as (e: typeof event) => void)(event);
    expect(props.onChange).toHaveBeenCalledWith(
      expect.objectContaining({ rating: 4 }),
    );
    // The feed never sees the arrow (no like / skip behind the dialog).
    expect(event.stopPropagation).toHaveBeenCalled();
    expect(event.preventDefault).toHaveBeenCalled();
  });

  it("the purchased size (no size to choose), «Розмір підійшов?» (optional), the N/1000 counter", () => {
    const out = renderToString(<ReviewFormView {...form().props} />);
    expect(out).toContain("Ви купили розмір M");
    expect(out).not.toContain("<select");
    expect(out).toContain("Розмір підійшов?");
    expect(out).toContain("необов&#x27;язково");
    expect(out).toMatch(/Маломірить[\s\S]*Точно[\s\S]*Великомірить/);
    expect(out).toContain("6/1000");
    expect(out).toContain("Надіслати");
    expect(out).not.toContain("Видалити");
    expect(
      renderToString(
        <ReviewFormView {...form({ purchasedSize: null }).props} />,
      ),
    ).not.toContain("Ви купили");
  });

  it("a fit button toggles", () => {
    const { props, all } = form({
      values: { ...EMPTY_REVIEW_FORM, fit: "RUNS_SMALL" },
    });
    const small = all.find(
      (el) => el.type === "button" && el.props.children === "Маломірить",
    );
    expect(small?.props["aria-pressed"]).toBe(true);
    (small?.props.onClick as () => void)();
    expect(props.onChange).toHaveBeenCalledWith(
      expect.objectContaining({ fit: null }),
    );
  });

  it("checks the rating and the text before sending", () => {
    expect(validateReview(EMPTY_REVIEW_FORM)).toEqual({
      rating: t.ratingRequired,
      text: t.textRequired,
    });
    expect(
      validateReview({ ...EMPTY_REVIEW_FORM, rating: 5, text: "   " }).text,
    ).toBe(t.textRequired);
    expect(
      validateReview({
        ...EMPTY_REVIEW_FORM,
        rating: 5,
        text: "a".repeat(1001),
      }).text,
    ).toBe(t.textTooLong(1000));
    expect(
      validateReview({
        ...EMPTY_REVIEW_FORM,
        rating: 5,
        text: "a".repeat(1000),
      }),
    ).toEqual({});
    expect(
      reviewRequest({ rating: 5, text: "  Гарний  ", fit: "RUNS_LARGE" }),
    ).toEqual({ rating: 5, text: "Гарний", fit: "RUNS_LARGE" });
  });

  it("shows the errors, the 422 «неприпустимі слова» under the text", () => {
    const shown = serverErrors(
      new ApiError(422, "REVIEW_TEXT_REJECTED", {
        text: "REVIEW_TEXT_REJECTED",
      }),
    );
    expect(shown).toEqual({
      fields: { text: messages.REVIEW_TEXT_REJECTED },
      form: null,
    });
    expect(messages.REVIEW_TEXT_REJECTED).toContain("неприпустимі слова");
    // 403 REVIEW_NOT_PURCHASED: once for the form.
    expect(serverErrors(new ApiError(403, "REVIEW_NOT_PURCHASED")).form).toBe(
      messages.REVIEW_NOT_PURCHASED,
    );
    expect(serverErrors(new ApiError(429, "TOO_MANY_REQUESTS")).form).toBe(
      t.tooMany,
    );
    const out = renderToString(
      <ReviewFormView
        {...form({ errors: shown.fields, formError: "Помилка мережі" }).props}
      />,
    );
    expect(out).toContain(messages.REVIEW_TEXT_REJECTED);
    expect(out).toContain('aria-invalid="true"');
    expect(out).toContain("Помилка мережі");
  });

  it("edits the own review: its values, «Видалити» that asks once more", () => {
    const mine = review({ mine: true, rating: 2, fit: null, sizeLabel: null });
    expect(initialValues(mine)).toEqual({
      rating: 2,
      text: mine.text,
      fit: null,
    });
    expect(initialValues(null)).toEqual(EMPTY_REVIEW_FORM);
    const out = renderToString(
      <ReviewFormView {...form({ editing: true }).props} />,
    );
    expect(out).toContain("Мій відгук");
    expect(out).toContain("Видалити");
    expect(
      renderToString(
        <ReviewFormView
          {...form({ editing: true, confirmDelete: true }).props}
        />,
      ),
    ).toContain("Точно видалити?");
  });

  it("«Розмір: S · В розмір» and its parts", () => {
    expect(sizeFitLine("S", "TRUE_TO_SIZE")).toBe("Розмір: S · В розмір");
    expect(sizeFitLine("S", null)).toBe("Розмір: S");
    expect(sizeFitLine(null, "RUNS_LARGE")).toBe("Великомірить");
    expect(sizeFitLine(null, null)).toBeNull();
    expect(fitChips(page([]).summary).map((chip) => chip.fit)).toEqual([
      "TRUE_TO_SIZE",
      "RUNS_SMALL",
    ]);
  });
});

describe("«Мої замовлення»: the received lines of an order", () => {
  it("each line once: those to review and those reviewed, of this order only", () => {
    const toReview = [purchase({ orderItemId: "a", orderNumber: "FUL-1" })];
    const reviewed = [
      purchase({ orderItemId: "b", orderNumber: "FUL-1", rating: 4 }),
      purchase({ orderItemId: "c", orderNumber: "FUL-2", rating: 5 }),
    ];
    expect(
      orderPurchases("FUL-1", { toReview, reviewed }).map((i) => i.orderItemId),
    ).toEqual(["a", "b"]);
    expect(orderPurchases("FUL-3", { toReview, reviewed })).toEqual([]);
    expect(orderPurchases("FUL-1", null)).toEqual([]);
  });
});

describe("the login's «next»", () => {
  it("never leaves the site after login", () => {
    for (const next of [
      "https://evil.example",
      "//evil.example",
      "/\\evil.example",
      "feed",
    ]) {
      expect(parseNextPath(new URLSearchParams({ next }))).toBeNull();
    }
    expect(parseNextPath(new URLSearchParams())).toBeNull();
  });
});
