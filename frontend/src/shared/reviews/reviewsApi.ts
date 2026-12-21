/**
 * Product reviews: the requests (all through api/client.ts) and their TanStack Query keys. The
 * buyer side (the card's back, «Усі відгуки», the form) and the brand cabinet (/brand/reviews)
 * both use this module.
 */
import { ApiError, apiDelete, apiGet, apiPost, apiPut } from "../../api/client";
import type {
  BrandReviewFilter,
  BrandReviewPage,
  Review,
  ReviewInsight,
  ReviewPage,
  ReviewRequest,
  ReviewSort,
  Reviewable,
} from "../../api/types";

/** The longest review text and brand reply (the server's limit). */
export const REVIEW_TEXT_MAX = 1000;

/* ---------- The buyer side ---------- */

export const reviewsKey = (productId: string) =>
  ["reviews", productId] as const;
export const reviewsPageKey = (productId: string, sort: ReviewSort) =>
  ["reviews", productId, "page", sort] as const;
export const myReviewKey = (productId: string) =>
  ["reviews", productId, "mine"] as const;

export function reviewsPath(
  productId: string,
  sort: ReviewSort = "new",
  cursor: string | null = null,
): string {
  const params = new URLSearchParams();
  if (sort !== "new") params.set("sort", sort);
  if (cursor !== null) params.set("cursor", cursor);
  const query = params.toString();
  return `/api/products/${encodeURIComponent(productId)}/reviews${query === "" ? "" : `?${query}`}`;
}

export function getReviews(
  productId: string,
  sort: ReviewSort = "new",
  cursor: string | null = null,
): Promise<ReviewPage> {
  return apiGet<ReviewPage>(reviewsPath(productId, sort, cursor));
}

const minePath = (productId: string) =>
  `/api/products/${encodeURIComponent(productId)}/reviews/mine`;

/** The buyer's own review, or null when there is none (404). */
export async function getMyReview(productId: string): Promise<Review | null> {
  try {
    return await apiGet<Review>(minePath(productId));
  } catch (error) {
    if (isStatus(error, 404)) return null;
    throw error;
  }
}

export function putMyReview(
  productId: string,
  body: ReviewRequest,
): Promise<Review> {
  return apiPut<Review>(minePath(productId), body);
}

export function deleteMyReview(productId: string): Promise<void> {
  return apiDelete<void>(minePath(productId));
}

/** «Що я можу оцінити» and the reviewed received lines (buyer only). */
export const reviewableKey = ["reviews", "reviewable"] as const;

export function getReviewable(): Promise<Reviewable> {
  return apiGet<Reviewable>("/api/me/reviewable");
}

/* ---------- The brand cabinet ---------- */

export const brandReviewsKey = ["brand", "reviews"] as const;
export const brandReviewsNewCountKey = [
  "brand",
  "reviews",
  "new-count",
] as const;
export const brandReviewInsightsKey = ["brand", "reviews", "insights"] as const;

export function brandReviewsPath(
  filter: BrandReviewFilter = "all",
  productId: string | null = null,
  cursor: string | null = null,
): string {
  const params = new URLSearchParams();
  if (filter !== "all") params.set("filter", filter);
  if (productId !== null) params.set("productId", productId);
  if (cursor !== null) params.set("cursor", cursor);
  const query = params.toString();
  return `/api/brand/reviews${query === "" ? "" : `?${query}`}`;
}

export function getBrandReviews(
  filter: BrandReviewFilter = "all",
  productId: string | null = null,
  cursor: string | null = null,
): Promise<BrandReviewPage> {
  return apiGet<BrandReviewPage>(brandReviewsPath(filter, productId, cursor));
}

export function getBrandReviewInsights(): Promise<ReviewInsight[]> {
  return apiGet<ReviewInsight[]>("/api/brand/reviews/insights");
}

export function getBrandReviewsNewCount(): Promise<{ count: number }> {
  return apiGet<{ count: number }>("/api/brand/reviews/new-count");
}

/** An empty text removes the reply. */
export function putBrandReply(reviewId: string, text: string): Promise<void> {
  return apiPut<void>(
    `/api/brand/reviews/${encodeURIComponent(reviewId)}/reply`,
    { text },
  );
}

export function reportReview(reviewId: string): Promise<void> {
  return apiPost<void>(
    `/api/brand/reviews/${encodeURIComponent(reviewId)}/report`,
  );
}

export function markReviewsSeen(ids: readonly string[]): Promise<void> {
  return apiPost<void>("/api/brand/reviews/seen", { ids });
}

/* ---------- Shared helpers ---------- */

function isStatus(error: unknown, status: number): boolean {
  return error instanceof ApiError && error.status === status;
}

/** «4.6» (one decimal, a dot like the spec's «★ 4.6»). */
export function formatAverage(average: number): string {
  return average.toFixed(1);
}
