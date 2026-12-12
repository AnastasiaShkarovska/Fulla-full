import type { CardSale } from "../api/types";
import { discountTexts as t } from "./messages";

/**
 * «Знижки й акції»: what a card shows of a brand's sale. The server already decides it (after
 * `saleEndsAt` it sends the old price as `priceUah` and no sale fields); the client only guards
 * against data it kept too long (a cached page, a saved favourite) and against nonsense.
 */
export interface ShownSale {
  oldPriceUah: number;
  percent: number;
  /** «15 грудня» (Kyiv date), or null when the sale has no end date. */
  endsOn: string | null;
}

/** The sale to show on a card at `now`, or null: no sale, a broken one, or one that ended. */
export function saleOf(
  card: CardSale & { priceUah: number },
  now: number = Date.now(),
): ShownSale | null {
  const old = card.oldPriceUah;
  if (old === undefined || !(old > card.priceUah) || card.priceUah < 0) {
    return null;
  }
  let endsOn: string | null = null;
  if (card.saleEndsAt !== undefined) {
    const end = Date.parse(card.saleEndsAt);
    if (Number.isNaN(end) || end <= now) return null;
    endsOn = formatSaleEnd(end);
  }
  const percent =
    card.discountPercent !== undefined && card.discountPercent > 0
      ? Math.round(card.discountPercent)
      : Math.round(((old - card.priceUah) * 100) / old);
  return { oldPriceUah: old, percent, endsOn };
}

const kyivDay = new Intl.DateTimeFormat("en-GB", {
  timeZone: "Europe/Kyiv",
  day: "numeric",
  month: "numeric",
});

/**
 * The last day of a sale in Kyiv, «15 грудня». One second is taken off first: the server may
 * send the sale's end as the first moment of the next day (00:00 Kyiv) or as the last moment of
 * the day (23:59:59); both read as «15 грудня».
 */
export function formatSaleEnd(end: number | string): string {
  const time = typeof end === "number" ? end : Date.parse(end);
  const parts = kyivDay.formatToParts(new Date(time - 1000));
  const day = Number(parts.find((p) => p.type === "day")?.value);
  const month = Number(parts.find((p) => p.type === "month")?.value);
  return `${day} ${t.monthsGenitive[month - 1] ?? ""}`;
}
