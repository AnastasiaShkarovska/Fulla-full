/**
 * The swipe deck with «Персональна стрічка» (shared/style/styleRanking.ts): the deck of
 * brandAffinity.ts, then the buyer's style preferences reorder everything after the cards
 * already on screen. The affinity order stays the tie-break; nothing is dropped.
 */
import type { StylePreferences } from "../../api/types";
import { isPersonalOn } from "../../shared/style/stylePreferences";
import {
  personalOrder,
  type RankableCard,
} from "../../shared/style/styleRanking";
import { brandKey } from "../catalog/catalog";
import { arrangeDeck } from "./brandAffinity";

type Deckable = Parameters<typeof arrangeDeck>[0][number];

export function arrangePersonalDeck<T extends Deckable & RankableCard>(
  cards: readonly T[],
  options: Parameters<typeof arrangeDeck>[1],
  prefs: StylePreferences,
): T[] {
  const arranged = arrangeDeck(cards, options);
  if (!isPersonalOn(prefs)) return arranged;
  const ids = new Set(cards.map((card) => card.id));
  const fixed = new Set((options.head ?? []).filter((id) => ids.has(id))).size;
  return [
    ...arranged.slice(0, fixed),
    ...personalOrder(arranged.slice(fixed), prefs, { brandKeyOf: brandKey }),
  ];
}
