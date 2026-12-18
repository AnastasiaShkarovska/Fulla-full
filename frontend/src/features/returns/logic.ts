import type {
  CreateReturnRequest,
  ReturnDetails,
  ReturnOptions,
  ReturnReason,
  ReturnShippingPayer,
  ReturnStatus,
  ReturnType,
} from "../../api/types";

/**
 * The rules of the returns pages without React (ADR-0034): what the form sends and refuses, who
 * pays the shipping, and the steps of the timeline. The server stays the authority on every one.
 */

export const RETURN_REASONS: readonly ReturnReason[] = [
  "WRONG_SIZE",
  "DISLIKED",
  "DEFECT",
  "WRONG_ITEM",
  "OTHER",
];

export const MAX_COMMENT = 500;
export const MAX_PHOTOS = 3;
export const PHOTO_TYPES = "image/png,image/jpeg,image/webp";

export interface ReturnFormState {
  type: ReturnType;
  /** orderItemId → how many (only the ticked lines). */
  selected: Record<string, number>;
  /** orderItemId → the variant to exchange it for. */
  exchange: Record<string, string>;
  reason: ReturnReason | null;
  comment: string;
  photoCount: number;
}

export const emptyReturnForm: ReturnFormState = {
  type: "RETURN",
  selected: {},
  exchange: {},
  reason: null,
  comment: "",
  photoCount: 0,
};

export type ReturnFormField =
  "items" | "exchange" | "reason" | "comment" | "photos";

export type ReturnFormProblem =
  | "pickItem"
  | "pickExchange"
  | "pickReason"
  | "commentTooLong"
  | "photosRequired"
  | "tooManyPhotos";

/** The problems of the form in its order on screen; empty = it can be sent. */
export function returnFormProblems(
  form: ReturnFormState,
  options: Pick<ReturnOptions, "photoRequiredFor">,
): Partial<Record<ReturnFormField, ReturnFormProblem>> {
  const problems: Partial<Record<ReturnFormField, ReturnFormProblem>> = {};
  const ids = Object.keys(form.selected);
  if (ids.length === 0) problems.items = "pickItem";
  else if (
    form.type === "EXCHANGE" &&
    ids.some((id) => form.exchange[id] === undefined)
  )
    problems.exchange = "pickExchange";
  if (form.reason === null) problems.reason = "pickReason";
  if (form.comment.trim().length > MAX_COMMENT)
    problems.comment = "commentTooLong";
  if (form.photoCount > MAX_PHOTOS) problems.photos = "tooManyPhotos";
  else if (
    form.reason !== null &&
    options.photoRequiredFor.includes(form.reason) &&
    form.photoCount === 0
  )
    problems.photos = "photosRequired";
  return problems;
}

/** The JSON part of POST /api/returns (call after returnFormProblems is empty). */
export function toCreateRequest(
  brandOrderId: string,
  form: ReturnFormState,
): CreateReturnRequest {
  const comment = form.comment.trim();
  return {
    brandOrderId,
    type: form.type,
    reason: form.reason ?? "OTHER",
    ...(comment === "" ? {} : { comment }),
    items: Object.entries(form.selected).map(([orderItemId, quantity]) => ({
      orderItemId,
      quantity,
      ...(form.type === "EXCHANGE" && form.exchange[orderItemId] !== undefined
        ? { exchangeVariantId: form.exchange[orderItemId] }
        : {}),
    })),
  };
}

/** «Доставку повернення оплачує: …» for the chosen reason; null = by the brand's rule. */
export function shippingPayerFor(
  options: Pick<ReturnOptions, "shippingPayerByReason">,
  reason: ReturnReason | null,
): ReturnShippingPayer | null {
  return reason === null ? null : options.shippingPayerByReason[reason];
}

/**
 * About what comes back for a return: the lines' prices. The server counts the exact sum (the
 * order's discounts taken off), so the page calls it an estimate.
 */
export function estimatedRefund(
  form: ReturnFormState,
  options: Pick<ReturnOptions, "items">,
): number {
  if (form.type !== "RETURN") return 0;
  return options.items.reduce(
    (sum, line) =>
      sum + (form.selected[line.orderItemId] ?? 0) * line.unitPriceUah,
    0,
  );
}

const RETURN_PATH: readonly ReturnStatus[] = [
  "REQUESTED",
  "APPROVED",
  "SHIPPED_BACK",
  "RECEIVED",
  "REFUNDED",
  "CLOSED",
];
const EXCHANGE_PATH: readonly ReturnStatus[] = [
  "REQUESTED",
  "APPROVED",
  "SHIPPED_BACK",
  "RECEIVED",
  "EXCHANGE_SHIPPED",
  "CLOSED",
];

export interface TimelineStep {
  status: ReturnStatus;
  /** When it happened; undefined = still ahead. */
  at?: string;
  done: boolean;
  /** The step the request is in now. */
  current: boolean;
}

/**
 * The vertical timeline of /returns/:id: what happened (the history, in order) and then the
 * usual steps still ahead of the current state (none after a rejection, a cancel or a close).
 */
export function timelineSteps(
  details: Pick<ReturnDetails, "type" | "status" | "history" | "createdAt">,
): TimelineStep[] {
  const passed: TimelineStep[] = details.history.map((entry) => ({
    status: entry.to,
    at: entry.at,
    done: true,
    current: false,
  }));
  if (passed.length === 0)
    passed.push({
      status: "REQUESTED",
      at: details.createdAt,
      done: true,
      current: false,
    });
  const last = passed[passed.length - 1];
  if (last !== undefined) last.current = true;

  const path = details.type === "EXCHANGE" ? EXCHANGE_PATH : RETURN_PATH;
  const from =
    details.status === "REFUND_FAILED"
      ? path.indexOf("RECEIVED")
      : path.indexOf(details.status);
  const ahead =
    from < 0
      ? []
      : path.slice(from + 1).map((status) => ({
          status,
          done: false,
          current: false,
        }));
  return [...passed, ...ahead];
}

/** What the buyer can do with the request now. */
export function buyerActions(status: ReturnStatus): {
  cancel: boolean;
  shipBack: boolean;
  dispute: boolean;
} {
  return {
    cancel: status === "REQUESTED" || status === "APPROVED",
    shipBack: status === "APPROVED",
    dispute: status === "REJECTED",
  };
}
