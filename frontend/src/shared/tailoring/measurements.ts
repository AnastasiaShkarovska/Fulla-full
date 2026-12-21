import type { MeasurementKey, MeasurementValues } from "../../api/types";
import { tailoringTexts as t } from "../messages";

/**
 * «Пошиття під мірки»: the one list of measurements in centimetres with their ranges — the
 * same as the server's ua.fulla.common.Measurements (api.md §2.8). The order is the order of
 * the fields everywhere. Pure rules, the tests call them.
 */
export const MEASUREMENTS: readonly {
  key: MeasurementKey;
  min: number;
  max: number;
}[] = [
  { key: "height", min: 120, max: 220 },
  { key: "chest", min: 60, max: 160 },
  { key: "waist", min: 50, max: 150 },
  { key: "hips", min: 60, max: 170 },
  { key: "sleeve", min: 40, max: 80 },
  { key: "inseam", min: 50, max: 100 },
  { key: "shoulders", min: 30, max: 60 },
];

export const MAX_MEASUREMENT_COMMENT = 500;

/** The keys in the list's order. */
export function orderedKeys(keys: readonly MeasurementKey[]): MeasurementKey[] {
  return MEASUREMENTS.map((m) => m.key).filter((k) => keys.includes(k));
}

export function rangeOf(key: MeasurementKey): { min: number; max: number } {
  const found = MEASUREMENTS.find((m) => m.key === key);
  return found === undefined ? { min: 0, max: 0 } : found;
}

/** What the fields hold: the typed text by key (a field may be empty). */
export type MeasurementDraft = Partial<Record<MeasurementKey, string>>;

/** «88,5» and «88.5» are the same; anything else is not a number. */
export function parseCm(text: string | undefined): number | null {
  if (text === undefined) return null;
  const clean = text.trim().replace(",", ".");
  if (clean === "" || !/^\d{1,3}(\.\d{1,2})?$/.test(clean)) return null;
  return Number(clean);
}

/** The error under one field, or null: required and empty, not a number, out of range, not ½ cm. */
export function measurementError(
  key: MeasurementKey,
  text: string | undefined,
  required: boolean,
): string | null {
  const empty = text === undefined || text.trim() === "";
  if (empty) return required ? t.required : null;
  const value = parseCm(text);
  const { min, max } = rangeOf(key);
  if (value === null || value < min || value > max) {
    return t.outOfRange(min, max);
  }
  if (Math.round(value * 2) !== value * 2) return t.halfStep;
  return null;
}

/** Every field's error (only the wrong ones); the comment's under `comment`. */
export function measurementErrors(
  keys: readonly MeasurementKey[],
  draft: MeasurementDraft,
  comment = "",
  required = true,
): Partial<Record<MeasurementKey | "comment", string>> {
  const errors: Partial<Record<MeasurementKey | "comment", string>> = {};
  for (const key of keys) {
    const error = measurementError(key, draft[key], required);
    if (error !== null) errors[key] = error;
  }
  if (comment.trim().length > MAX_MEASUREMENT_COMMENT) {
    errors.comment = t.commentTooLong;
  }
  return errors;
}

/** The fields' values for the API (only the given keys, only numbers). */
export function toValues(
  keys: readonly MeasurementKey[],
  draft: MeasurementDraft,
): MeasurementValues {
  const values: MeasurementValues = {};
  for (const key of keys) {
    const value = parseCm(draft[key]);
    if (value !== null) values[key] = value;
  }
  return values;
}

/** Saved (or the line's) values into the fields: «88.5» → «88,5» is left as the number reads. */
export function toDraft(
  keys: readonly MeasurementKey[],
  values: MeasurementValues | undefined,
): MeasurementDraft {
  const draft: MeasurementDraft = {};
  for (const key of keys) {
    const value = values?.[key];
    if (value !== undefined) draft[key] = String(value);
  }
  return draft;
}

/** Do the saved values fill at least one of the fields asked. */
export function canPrefill(
  keys: readonly MeasurementKey[],
  saved: MeasurementValues | undefined,
): boolean {
  return keys.some((k) => saved?.[k] !== undefined);
}

/** One line for the cart and the orders: «Груди 88 · Талія 68 · Стегна 94». */
export function measurementSummary(
  values: MeasurementValues | undefined,
): string {
  return MEASUREMENTS.filter((m) => values?.[m.key] !== undefined)
    .map((m) => `${t.short[m.key]} ${formatCm(values?.[m.key] ?? 0)}`)
    .join(" · ");
}

/** 88 → «88», 88.5 → «88,5» (Ukrainian decimal comma). */
export function formatCm(value: number): string {
  return String(value).replace(".", ",");
}
