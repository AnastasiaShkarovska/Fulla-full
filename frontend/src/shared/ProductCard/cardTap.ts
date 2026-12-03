/**
 * A tap / click anywhere on the product card (the swipe feed, the full card over the catalogue
 * and «Вподобане») flips it, like «Перевернути»: to the back and back again. A tap is a short
 * press that barely moved; anything else is a drag (a swipe) or a scroll and never flips.
 * Kept free of React and the DOM, so the rules are tested in node.
 */

/** Further than this (px) from the press point is a drag, not a tap. */
export const TAP_MAX_MOVE = 8;
/** Longer than this (ms) is a long press (e.g. selecting text), not a tap. */
export const TAP_MAX_DURATION = 300;

/**
 * Inside these the click belongs to the control itself: «Перевернути» flips once by its own
 * handler, ♥, «Перейти на сайт бренду» and other buttons and links do their job; a size circle
 * with its hint is [data-no-flip]. Not [role='button']: the card itself is one (ProductCard).
 */
export const NO_FLIP_SELECTOR =
  "button, a, input, select, textarea, label, summary, [data-no-flip]";

/** The part of a DOM event the tap logic reads. */
export interface TapPoint {
  clientX: number;
  clientY: number;
  timeStamp: number;
}

export interface TapClick extends TapPoint {
  target: { closest?: (selector: string) => unknown } | null;
}

export interface CardTapOptions {
  /** Selected text on the page (window.getSelection); a click that ends a selection never flips. */
  hasSelection?: () => boolean;
}

/** The card's state at the moment of the click. */
export interface CardTapContext {
  /** False while the card flies off after a swipe: then a click does nothing. */
  active: boolean;
  /** Turns the card over (to the back, or back to the photo). */
  onFlip: () => void;
}

/** Handlers for the card's wrapper: pointer down / cancel, drag start, scroll and click. */
export function createCardTap({
  hasSelection = () => false,
}: CardTapOptions = {}) {
  let start: TapPoint | null = null;
  // Set by a drag or a scroll after the press: the following click is not a tap.
  let spoiled = false;

  return {
    pointerDown(point: TapPoint) {
      start = {
        clientX: point.clientX,
        clientY: point.clientY,
        timeStamp: point.timeStamp,
      };
      spoiled = false;
    },
    /** The browser took the touch over (page or description scroll). */
    pointerCancel() {
      start = null;
    },
    dragStart() {
      spoiled = true;
    },
    /** Any scroll inside the card (the long description on the back). */
    scroll() {
      if (start !== null) spoiled = true;
    },
    /** Returns true when the click flipped the card. */
    click(event: TapClick, { active, onFlip }: CardTapContext): boolean {
      const press = start;
      start = null;
      if (press === null || spoiled || !active) return false;
      if (event.target?.closest?.(NO_FLIP_SELECTOR)) return false;
      const moved = Math.hypot(
        event.clientX - press.clientX,
        event.clientY - press.clientY,
      );
      if (moved >= TAP_MAX_MOVE) return false;
      if (event.timeStamp - press.timeStamp >= TAP_MAX_DURATION) return false;
      if (hasSelection()) return false;
      onFlip();
      return true;
    },
  };
}

export type CardTap = ReturnType<typeof createCardTap>;
