import { useState } from "react";
import type { FeedCard } from "../api/types";
import { useFeed } from "./feedQuery";
import { cardOfColor, modelColorsOf } from "./modelColors";

/**
 * Colour switching on the open card, kept in the page: which colour of `base`'s model is shown.
 * `chosenId` (the colour of the address, ProductModal) wins over the colour chosen here; a new
 * `base` starts with its own colour. The cards of the other colours come from the feed (loaded
 * only when the card is a colour of a model).
 */
export function useColorChoice(
  base: FeedCard | null,
  chosenId: string | null = null,
): {
  /** The card to show: `base` or the card of the chosen colour. */
  shown: FeedCard | null;
  /** Shows the card of another colour (an ID of `base`'s modelColors). */
  choose: (productId: string) => void;
  /** Whether the card of that colour is there to show (never the wrong photo). */
  canShow: (productId: string) => boolean;
} {
  const isModel = base !== null && modelColorsOf(base).length > 1;
  const feed = useFeed({ enabled: isModel });
  const [choice, setChoice] = useState<{ baseId: string; id: string } | null>(
    null,
  );
  if (base === null) {
    return { shown: null, choose: () => {}, canShow: () => false };
  }
  const canShow = (productId: string) =>
    cardOfColor(base, productId, feed.data?.items) !== null;
  const id =
    chosenId ??
    (choice !== null && choice.baseId === base.id ? choice.id : base.id);
  const shown = cardOfColor(base, id, feed.data?.items) ?? base;
  return {
    shown,
    choose: (productId) => {
      // Only a colour whose card is there to show: never the wrong photo.
      if (!canShow(productId)) return;
      setChoice({ baseId: base.id, id: productId });
    },
    canShow,
  };
}
