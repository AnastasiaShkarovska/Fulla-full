import type { FeedCard } from "../../api/types";
import { cardWithColor } from "../../shared/modelColors";

/** ?product=<id>: the full card open over the catalogue; a link to it can be shared. */
export const PRODUCT_PARAM = "product";

/** history state of the entry that opening the card pushed: «×» then goes back to the page. */
export interface ProductModalState {
  productModal: true;
  /**
   * Colour switching: how many colours were chosen on the open card since it was opened, each
   * a history entry of its own («Назад» shows the colour before); «×» goes back past them all.
   */
  colorSteps?: number;
}

/** The address with the card open: the same filters, plus ?product=<id>. */
export function withProduct(
  params: URLSearchParams,
  id: string,
): URLSearchParams {
  const next = new URLSearchParams(params);
  next.set(PRODUCT_PARAM, id);
  return next;
}

/** The address without the card: the filters stay as they are. */
export function withoutProduct(params: URLSearchParams): URLSearchParams {
  const next = new URLSearchParams(params);
  next.delete(PRODUCT_PARAM);
  return next;
}

/**
 * The card of ?product=<id> when the catalogue has it; for a colour of a model the list holds
 * another colour of, that card (ProductModal shows the colour of the URL); otherwise null (the
 * param is ignored).
 */
export function productOfUrl(
  params: URLSearchParams,
  items: readonly FeedCard[],
): FeedCard | null {
  const id = params.get(PRODUCT_PARAM);
  if (id === null || id === "") return null;
  return items.find((card) => card.id === id) ?? cardWithColor(items, id);
}

/**
 * The history state for showing another colour of the open card: one more entry when the card
 * was opened from the page (so «Назад» shows the colour before), null when it was opened from a
 * link — then the address is replaced and «×» removes the param as before.
 */
export function colorStepState(state: unknown): ProductModalState | null {
  if (!isProductModalState(state)) return null;
  return { productModal: true, colorSteps: (state.colorSteps ?? 0) + 1 };
}

function isProductModalState(state: unknown): state is ProductModalState {
  return (
    typeof state === "object" &&
    state !== null &&
    (state as Partial<ProductModalState>).productModal === true
  );
}

/**
 * How «×», Esc and the backdrop close the card. Opened from the page (a pushed history entry):
 * one step back, so «Назад» afterwards does not reopen it. Opened from a link (?product= in
 * the address the page started with): the param is removed in place.
 */
export function closeAction(
  state: unknown,
  params: URLSearchParams,
):
  | { kind: "back"; steps?: number }
  | { kind: "replace"; params: URLSearchParams } {
  if (!isProductModalState(state)) {
    return { kind: "replace", params: withoutProduct(params) };
  }
  // Past the colours chosen on the card too (colorStepState).
  const colorSteps = state.colorSteps ?? 0;
  return colorSteps > 0
    ? { kind: "back", steps: 1 + colorSteps }
    : { kind: "back" };
}

/** How far «×» goes back for closeAction's `back`. */
export function backSteps(action: { kind: "back"; steps?: number }): number {
  return -(action.steps ?? 1);
}
