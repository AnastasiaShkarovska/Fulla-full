import { recordBrandClick } from "../../shared/brandClicks";
import { withUtm } from "../../shared/links";

export type FeedCommand = "like" | "skip" | "flip" | "open" | "undo";

/** «O» opens the brand's site; «щ» is the same key on the Ukrainian layout. */
const OPEN_KEYS = ["o", "O", "щ", "Щ"];
/** Ctrl/Cmd+Z: «z», or «я» on the Ukrainian layout (the same physical key, KeyZ). */
const UNDO_LETTERS = ["z", "Z", "я", "Я"];

/** What a key press means on the feed page, or null to let the browser handle it. */
export function feedCommandForKey(event: {
  key: string;
  altKey?: boolean;
  ctrlKey?: boolean;
  metaKey?: boolean;
  shiftKey?: boolean;
  /** Tag name of the focused element, e.g. "BUTTON". */
  targetTag?: string;
  targetEditable?: boolean;
  /** Focus is inside a control that must keep the keys (data-no-swipe: «На сайт бренду»). */
  targetNoSwipe?: boolean;
  /** KeyboardEvent.code, e.g. "KeyZ": the key whatever the layout. */
  code?: string;
}): FeedCommand | null {
  const tag = event.targetTag?.toUpperCase() ?? "";
  const typing =
    event.targetEditable === true ||
    ["INPUT", "TEXTAREA", "SELECT"].includes(tag);
  // «Повернути попередню» (ADR-0021): Ctrl/Cmd+Z or Backspace, never in a field or on
  // «На сайт бренду» (there they keep their usual meaning).
  const undoChord =
    (event.ctrlKey === true || event.metaKey === true) &&
    !event.altKey &&
    !event.shiftKey &&
    (event.code === "KeyZ" || UNDO_LETTERS.includes(event.key));
  const backspace =
    event.key === "Backspace" &&
    !event.altKey &&
    !event.ctrlKey &&
    !event.metaKey &&
    !event.shiftKey;
  if (undoChord || backspace) {
    return typing || event.targetNoSwipe ? null : "undo";
  }
  // Shift is allowed only for «O» (Caps / Shift give «O»).
  if (event.altKey || event.ctrlKey || event.metaKey) return null;
  if (event.shiftKey && !OPEN_KEYS.includes(event.key)) return null;
  // Never steal typing from a form field.
  if (typing) return null;
  // On «На сайт бренду» the keys belong to the link (Enter opens it), never to the swipe.
  if (event.targetNoSwipe) return null;
  if (OPEN_KEYS.includes(event.key)) return "open";
  if (event.key === "ArrowRight") return "like";
  if (event.key === "ArrowLeft") return "skip";
  // Space on a focused button or link must press that button, not flip the card.
  if (event.key === " " && !["BUTTON", "A", "SUMMARY"].includes(tag)) {
    return "flip";
  }
  return null;
}

/**
 * «O» on the feed: opens the current card's product page in a new tab, through withUtm like
 * «На сайт бренду». Does nothing without a card or a product URL; never likes or skips.
 */
export function openBrandSite(
  card: { productUrl?: string | null; brandName?: string } | null | undefined,
  open: (url: string) => void = (url) => {
    window.open(url, "_blank", "noopener,noreferrer");
  },
): boolean {
  const href = withUtm(card?.productUrl);
  if (href === null) return false;
  open(href);
  if (card?.brandName !== undefined) recordBrandClick(card.brandName);
  return true;
}
