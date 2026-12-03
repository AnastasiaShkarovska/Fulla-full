/**
 * What the «Вподобане» list shows over itself: the full card of one product (`openId`).
 * Kept free of React so the tests can step through it in node.
 */
export interface SavedProductsState {
  openId: string | null;
}

export type SavedProductsAction =
  /** A click, Enter or Space on a compact card. */
  | { type: "open"; id: string }
  /** The «×» of the full card, Esc, a click on the dimmed page; also when its product is removed. */
  | { type: "close" };

export const initialSavedProductsState: SavedProductsState = {
  openId: null,
};

export function savedProductsReducer(
  state: SavedProductsState,
  action: SavedProductsAction,
): SavedProductsState {
  switch (action.type) {
    case "open":
      return { openId: action.id };
    case "close":
      return { ...state, openId: null };
  }
}
