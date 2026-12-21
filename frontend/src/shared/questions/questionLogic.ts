/**
 * Hook-free rules of «Запитати бренд» (ADR-0035), tested in node: the form's checks, the server's
 * errors as the form shows them, names and time labels. Questions are private (buyer ↔ brand):
 * there is no public list on the product.
 */
import { ApiError } from "../../api/client";
import { errorCodeOf, errorMessage } from "../errors";
import { questionTexts as t } from "../messages";
import { QUESTION_TEXT_MAX } from "./questionsApi";

/** «Запитати бренд про цю річ»: only the text (the server files it under OTHER). */
export interface QuestionFormValues {
  text: string;
}

export interface QuestionFormErrors {
  text?: string;
}

export const EMPTY_QUESTION: QuestionFormValues = { text: "" };

export function validateQuestion(
  values: QuestionFormValues,
): QuestionFormErrors {
  const errors: QuestionFormErrors = {};
  const length = values.text.trim().length;
  if (length === 0 || length > QUESTION_TEXT_MAX) errors.text = t.textRequired;
  return errors;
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
