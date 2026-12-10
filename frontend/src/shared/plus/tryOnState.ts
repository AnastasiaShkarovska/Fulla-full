import { ApiError } from "../../api/client";
import type { TryOnMode } from "../../api/types";
import { messages, plusTexts as t } from "../messages.uk";

/** The «Примірка» window: nothing asked yet, waiting, the picture, or an error. */
export type TryOnState =
  | { kind: "idle" }
  | { kind: "loading" }
  | { kind: "done"; url: string; mode: TryOnMode }
  | { kind: "error"; message: string; canRetry: boolean };

export const TRY_ON_IDLE: TryOnState = { kind: "idle" };

/** The «Примірка» state for a failed request: its message, and a retry unless retrying cannot help. */
export function tryOnErrorState(error: unknown): TryOnState {
  return {
    kind: "error",
    message: tryOnErrorMessage(error),
    // No model for this kind of clothing (suits, homewear, other): asking again changes nothing.
    canRetry: !(
      error instanceof ApiError && error.code === "TRY_ON_GARMENT_UNSUPPORTED"
    ),
  };
}

/** A clear message for a failed try-on: the code's own text, or «Не вдалося приміряти». */
export function tryOnErrorMessage(error: unknown): string {
  if (error instanceof ApiError && error.code !== "SERVICE_UNAVAILABLE") {
    return messages[error.code];
  }
  return messages.TRY_ON_FAILED;
}

/** X-Try-On-Mode → TryOnMode; anything unknown (or missing) is treated as the demo. */
export function tryOnMode(header: string | null): TryOnMode {
  return header === "external" || header === "fallback" ? header : "demo";
}

/**
 * The caption under the picture: «Демо-примірка» for the demo provider, the «busy» note when
 * the real service failed and the demo stands in (then «Спробувати ще раз» is offered too),
 * nothing for a real picture.
 */
export function tryOnCaption(state: TryOnState): string | null {
  if (state.kind !== "done") return null;
  if (state.mode === "fallback") return t.tryOnBusy;
  return state.mode === "demo" ? t.tryOnDemo : null;
}
