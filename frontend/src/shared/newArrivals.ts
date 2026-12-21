/**
 * «Новинки» (ADR-0036). The rule itself is the server's: a card is new while it was FIRST
 * published within the last 14 days (`isNew`, `newUntil` on every card; `newArrivalDays` in
 * GET /api/config; the «Новинки» page's window in `newWindowDays`). Here are only the URL
 * parameter, the page's groups and the «до ДД.ММ» date — no day counts of their own.
 */

/** ?new=true: «Новинки» in the menus, the header and the swipe feed. */
export const NEW_PARAM = "new";

/** The «Новинки» view: ?new=true (also «1»). */
export function isNewArrivalsView(params: URLSearchParams): boolean {
  const value = params.get(NEW_PARAM);
  return value === "true" || value === "1";
}

const DAY_MS = 24 * 60 * 60 * 1000;
const WEEK_MS = 7 * DAY_MS;

export type NewArrivalGroup = "thisWeek" | "lastWeek" | "earlier";

/**
 * The group of a card on the «Новинки» page by its first publication: the last 7 days «Цього
 * тижня», the 7 before them «Минулого тижня», older (only in the widened month) «Раніше».
 */
export function newArrivalGroup(
  firstPublishedAt: string | undefined,
  now: number,
): NewArrivalGroup {
  const time =
    firstPublishedAt === undefined ? NaN : Date.parse(firstPublishedAt);
  if (Number.isNaN(time)) return "earlier";
  const age = now - time;
  if (age < WEEK_MS) return "thisWeek";
  if (age < 2 * WEEK_MS) return "lastWeek";
  return "earlier";
}

/** The page's cards in their groups, in this order, each in the order given; empty ones left out. */
export function groupNewArrivals<T extends { firstPublishedAt?: string }>(
  cards: readonly T[],
  now: number,
): { group: NewArrivalGroup; cards: T[] }[] {
  const order: NewArrivalGroup[] = ["thisWeek", "lastWeek", "earlier"];
  const byGroup = new Map<NewArrivalGroup, T[]>(order.map((g) => [g, []]));
  for (const card of cards) {
    byGroup.get(newArrivalGroup(card.firstPublishedAt, now))!.push(card);
  }
  return order
    .map((group) => ({ group, cards: byGroup.get(group)! }))
    .filter((entry) => entry.cards.length > 0);
}

/**
 * «ДД.ММ» of `newUntil` in Kyiv: the last day the card is «Новинка». newUntil is the exact
 * moment it stops being new, so a card first published at 10:00 is new until 10:00 of that
 * day: the date shown is that day.
 */
export function newUntilLabel(newUntil: string | undefined): string | null {
  if (newUntil === undefined) return null;
  const time = Date.parse(newUntil);
  if (Number.isNaN(time)) return null;
  const parts = new Intl.DateTimeFormat("uk-UA", {
    timeZone: "Europe/Kyiv",
    day: "2-digit",
    month: "2-digit",
  }).formatToParts(new Date(time));
  const day = parts.find((p) => p.type === "day")?.value;
  const month = parts.find((p) => p.type === "month")?.value;
  return day && month ? `${day}.${month}` : null;
}
