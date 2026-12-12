/**
 * The swipe deck with «Персональна стрічка» (shared/style/styleRanking.ts): since ADR-0031 the
 * buyer's style preferences are a part of each card's weight in smartDeck.ts (while the switch
 * is on), next to the brand scores of brandAffinity.ts, the season, «Новинка» and «Популярне» —
 * a soft boost, never a filter; the brand quotas of the windows hold on top of it.
 */
import {
  arrangeSmartDeck,
  type DeckCard,
  type DeckEntry,
  type RankContext,
} from "./smartDeck";

export function arrangePersonalDeck<T extends DeckCard>(
  cards: readonly T[],
  options: Parameters<typeof arrangeSmartDeck>[2],
  ctx: RankContext,
): DeckEntry<T>[] {
  return arrangeSmartDeck(cards, ctx, options);
}
