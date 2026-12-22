/**
 * Hook-free rules of «Запитати бренд» (ADR-0035), tested in node: the chat's checks, the server's
 * errors as the chat shows them, names and time labels. Questions are private (buyer ↔ brand):
 * there is no public list on the product.
 */
import { ApiError } from "../../api/client";
import type { QuestionSummary } from "../../api/types";
import { errorCodeOf, errorMessage } from "../errors";
import { questionTexts as t } from "../messages";
import { QUESTION_TEXT_MAX } from "./questionsApi";

export interface QuestionFormErrors {
  text?: string;
}

/** The product's thread the buyer can still write in: the newest one that is not closed. */
export function openThreadFor(
  questions: readonly QuestionSummary[],
  productId: string,
): QuestionSummary | undefined {
  return questions
    .filter((q) => q.product.id === productId && q.status !== "CLOSED")
    .sort((a, b) => Date.parse(b.updatedAt) - Date.parse(a.updatedAt))[0];
}

/** Enter sends; Shift+Enter is a new line, and Enter that ends an IME composition only ends it. */
export function isSendKey(event: {
  key: string;
  shiftKey: boolean;
  nativeEvent: { isComposing: boolean };
}): boolean {
  return (
    event.key === "Enter" && !event.shiftKey && !event.nativeEvent.isComposing
  );
}

/** A chat message: 1–1000 characters after trimming. */
export function canSend(text: string): boolean {
  const length = text.trim().length;
  return length > 0 && length <= QUESTION_TEXT_MAX;
}

/** The server's answer as the form shows it: the text under the text, 429 and the rest once. */
export function questionServerErrors(error: unknown): {
  fields: QuestionFormErrors;
  form: string | null;
} {
  const code = errorCodeOf(error);
  if (code === "TOO_MANY_REQUESTS") return { fields: {}, form: t.tooMany };
  const fields = error instanceof ApiError ? error.fields : {};
  if (code === "VALIDATION_FAILED" && fields.text !== undefined) {
    return { fields: { text: t.textRequired }, form: null };
  }
  return { fields: {}, form: errorMessage(error) };
}

/** «Олена К.» as the server gives it, or «Покупець». */
export function askedByLabel(askedBy: string | null | undefined): string {
  return askedBy === null || askedBy === undefined || askedBy.trim() === ""
    ? t.buyer
    : askedBy;
}

/** «18.12.2026, 14:05» in the page's time zone. */
export function formatMessageTime(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "";
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${pad(date.getDate())}.${pad(date.getMonth() + 1)}.${date.getFullYear()}, ${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

/** The badge's number: «99+» above 99. */
export function badgeLabel(count: number): string {
  return count > 99 ? "99+" : String(count);
}
