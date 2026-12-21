/**
 * The rules of product reviews without React: the fit chips, the form's checks, the stars'
 * keys, «2 год тому», the hints. The components and their tests use them.
 */
import {
  REVIEW_FITS,
  type PurchasedItem,
  type ReviewFit,
  type ReviewInsight,
  type ReviewRequest,
  type ReviewSummary,
} from "../../api/types";
import { cabinetReviewTexts, reviewTexts } from "../messages";
import { REVIEW_TEXT_MAX } from "./reviewsApi";

/** A text longer than this is cut on the card, with «Читати далі». */
export const REVIEW_PREVIEW_CHARS = 220;

/** How many reviews the card's back shows (the newest). */
export const CARD_REVIEWS_SHOWN = 2;

export interface FitChip {
  fit: ReviewFit;
  label: string;
  count: number;
}

/** «В розмір · 5», «Маломірить · 2», «Великомірить · 1»: only the ones somebody said. */
export function fitChips(summary: ReviewSummary): FitChip[] {
  return REVIEW_FITS.filter((fit) => (summary.fit[fit] ?? 0) > 0).map(
    (fit) => ({
      fit,
      label: reviewTexts.fitChip(reviewTexts.fits[fit], summary.fit[fit]),
      count: summary.fit[fit],
    }),
  );
}

/** «Розмір S · В розмір», «Розмір S», «Маломірить» or null. */
export function sizeFitLine(
  sizeLabel: string | null,
  fit: ReviewFit | null,
): string | null {
  const parts: string[] = [];
  if (sizeLabel !== null && sizeLabel !== "") {
    parts.push(reviewTexts.size(sizeLabel));
  }
  if (fit !== null) parts.push(reviewTexts.fits[fit]);
  return parts.length === 0 ? null : parts.join(" · ");
}

/** The author's first name, or «Покупець». */
export function authorName(author: string | null): string {
  return author !== null && author.trim() !== ""
    ? author
    : reviewTexts.anonymous;
}

/** Long enough to fold on the card. */
export function isLongReview(text: string): boolean {
  return text.length > REVIEW_PREVIEW_CHARS;
}

/** The folded text: cut at a word, with «…». */
export function previewText(text: string): string {
  if (!isLongReview(text)) return text;
  const cut = text.slice(0, REVIEW_PREVIEW_CHARS);
  const space = cut.lastIndexOf(" ");
  return `${(space > REVIEW_PREVIEW_CHARS / 2 ? cut.slice(0, space) : cut).trimEnd()}…`;
}

/* ---------- The form ---------- */

/** The size is never chosen: a review takes the purchased size (the server ties it to the order line). */
export interface ReviewFormValues {
  /** 0 = not chosen yet. */
  rating: number;
  text: string;
  fit: ReviewFit | null;
}

export type ReviewFormErrors = Partial<Record<"rating" | "text", string>>;

export const EMPTY_REVIEW_FORM: ReviewFormValues = {
  rating: 0,
  text: "",
  fit: null,
};

/** «Розмір підійшов?»: Маломірить / Точно / Великомірить, in this order. */
export const FIT_ANSWERS: readonly ReviewFit[] = [
  "RUNS_SMALL",
  "TRUE_TO_SIZE",
  "RUNS_LARGE",
];

/** The same rules as the server (1–5; 1–1000 characters after trim). */
export function validateReview(values: ReviewFormValues): ReviewFormErrors {
  const errors: ReviewFormErrors = {};
  if (
    !Number.isInteger(values.rating) ||
    values.rating < 1 ||
    values.rating > 5
  ) {
    errors.rating = reviewTexts.ratingRequired;
  }
  const text = values.text.trim();
  if (text === "") errors.text = reviewTexts.textRequired;
  else if (text.length > REVIEW_TEXT_MAX) {
    errors.text = reviewTexts.textTooLong(REVIEW_TEXT_MAX);
  }
  return errors;
}

export function reviewRequest(values: ReviewFormValues): ReviewRequest {
  return {
    rating: values.rating,
    text: values.text.trim(),
    fit: values.fit,
  };
}

/**
 * The card's review button: «Залишити відгук» only for a buyer who received the product and has
 * no review of it yet, «Редагувати мій відгук» for the author of one, nothing for anybody else
 * (a guest, a buyer who didn't buy it or hasn't received it yet).
 */
export function cardReviewAction(
  productId: string,
  hasMine: boolean,
  toReview: readonly PurchasedItem[] | null,
): "write" | "edit" | null {
  if (hasMine) return "edit";
  if (toReview?.some((item) => item.productId === productId)) return "write";
  return null;
}

/** The received lines of one order: each with its review state, for «Мої замовлення». */
export function orderPurchases(
  orderNumber: string,
  reviewable: { toReview: PurchasedItem[]; reviewed: PurchasedItem[] } | null,
): PurchasedItem[] {
  if (reviewable === null) return [];
  const toReviewIds = new Set(
    reviewable.toReview.map((item) => item.orderItemId),
  );
  return [
    ...reviewable.toReview,
    ...reviewable.reviewed.filter((item) => !toReviewIds.has(item.orderItemId)),
  ].filter((item) => item.orderNumber === orderNumber);
}

/**
 * The star radiogroup's keys (WAI-ARIA radio group): → and ↑ the next star, ← and ↓ the
 * previous one (wrapping around), Home the first, End the last. null = not a key of the group.
 */
export function ratingForKey(current: number, key: string): number | null {
  const from = current < 1 ? 0 : current;
  switch (key) {
    case "ArrowRight":
    case "ArrowUp":
      return from >= 5 ? 1 : from + 1;
    case "ArrowLeft":
    case "ArrowDown":
      return from <= 1 ? 5 : from - 1;
    case "Home":
      return 1;
    case "End":
      return 5;
    default:
      return null;
  }
}

/* ---------- The cabinet ---------- */

/** «щойно», «12 хв тому», «2 год тому», «3 дні тому». */
export function timeAgo(iso: string, now: number = Date.now()): string {
  const t = cabinetReviewTexts;
  const minutes = Math.floor((now - new Date(iso).getTime()) / 60_000);
  if (!Number.isFinite(minutes) || minutes < 1) return t.justNow;
  if (minutes < 60) return t.minutesAgo(minutes);
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return t.hoursAgo(hours);
  return t.daysAgo(Math.floor(hours / 24));
}

/** «Светр оверсайз: 40% покупців кажуть «маломірить» — …». */
export function insightText(insight: ReviewInsight): string | null {
  if (insight.fit === "TRUE_TO_SIZE") return null;
  return cabinetReviewTexts.insight(
    insight.name,
    insight.fit,
    Math.round(insight.share * 100),
  );
}
