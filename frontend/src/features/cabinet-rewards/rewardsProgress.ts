import type { CabinetRewards, RewardBadge } from "../../api/types";
import { APP_LANGUAGE, dateFormat } from "../../shared/locale";
import { rewardsTexts as t } from "../../shared/messages";
import { intlLocale, type Language } from "../../shared/language";

/**
 * The brand cabinet's «Нагороди» (ADR-0037), pure: what a progress bar shows and the «ще …»
 * line under it. The server counts everything (GET /api/cabinet/rewards); nothing is recounted
 * here, only turned into bars and words.
 */

type BadgeProgress = CabinetRewards["badges"][number];

/** A bar: how full (0…1) and the line under it; `done` when there is nothing left to do. */
export interface Bar {
  share: number;
  line: string | null;
  done: boolean;
}

const clamp = (value: number) => Math.min(1, Math.max(0, value));

/**
 * A badge's bar. While the sample is short, the share of it; once it is there, how close the
 * brand's value is to the rule (never full before the badge is earned). The line: what more is
 * needed, as the server counted it (`missing`), in the badge's own words.
 */
export function badgeBar(progress: BadgeProgress): Bar {
  if (progress.earned) return { share: 1, line: null, done: true };
  const { badge, sample, minSample, value, target } = progress;
  let share: number;
  if (sample < minSample) share = minSample === 0 ? 0 : sample / minSample;
  else if (value === undefined || value === null) share = 0;
  else if (badge === "FAST_REPLIES" || badge === "FEW_RETURNS")
    // Lower is better: the median hours, the share of returns.
    share = value <= 0 ? 0.99 : target / value;
  else share = target === 0 ? 0 : value / target;
  return {
    share: Math.min(clamp(share), 0.99),
    line: missingLine(badge, progress),
    done: false,
  };
}

function missingLine(badge: RewardBadge, progress: BadgeProgress): string {
  const { missing, sample, minSample } = progress;
  switch (badge) {
    case "BUYERS_FAVORITE":
      return sample < minSample
        ? t.more.reviews(missing)
        : t.more.fiveStarReviews(missing);
    case "FAST_SHIPPING":
      return t.more.fastOrders(missing);
    case "FAST_REPLIES":
      return missing > 0 ? t.more.questions(missing) : t.more.replyFaster;
    case "FEW_RETURNS":
      return t.more.items(missing);
  }
}

/** The next level's bar: completed orders of 90 days out of the level's minimum. */
export function tierBar(next: NonNullable<CabinetRewards["nextTier"]>): Bar {
  const share =
    next.ordersNeeded === 0 ? 1 : clamp(next.orders / next.ordersNeeded);
  return {
    share:
      next.ordersMissing === 0 ? Math.min(share, 1) : Math.min(share, 0.99),
    line: next.ordersMissing > 0 ? t.more.orders(next.ordersMissing) : null,
    done: next.ordersMissing === 0,
  };
}

/** «Бренд тижня» of this week: orders against the leader (one more wins), items against 5. */
export function weekBars(week: CabinetRewards["brandOfWeek"]): {
  orders: Bar;
  items: Bar;
} {
  const toLead = week.leaderOrders + 1;
  return {
    orders: {
      share: clamp(week.orders / Math.max(1, toLead)),
      line:
        week.ordersMissing > 0 ? t.more.weekOrders(week.ordersMissing) : null,
      done: week.ordersMissing === 0,
    },
    items: {
      share: clamp(week.items / Math.max(1, week.minItems)),
      line: week.itemsMissing > 0 ? t.more.weekItems(week.itemsMissing) : null,
      done: week.itemsMissing === 0,
    },
  };
}

/** A rating or a ratio for people: «4,6» / «4.6». */
export function decimal(
  value: number,
  language: Language = APP_LANGUAGE,
): string {
  return new Intl.NumberFormat(intlLocale(language), {
    maximumFractionDigits: 2,
  }).format(value);
}

/**
 * A week of the history: «12–17.01» (Kyiv days, the end day as the server gives it), or
 * «29.12–03.01» across two months.
 */
export function weekRange(
  startsAt: string,
  endsAt: string,
  language?: Language,
): string {
  const day = dateFormat(
    { day: "2-digit", month: "2-digit", timeZone: "Europe/Kyiv" },
    language,
  );
  const dayOnly = dateFormat(
    { day: "numeric", timeZone: "Europe/Kyiv" },
    language,
  );
  const start = new Date(startsAt);
  const end = new Date(endsAt);
  const month = dateFormat(
    { month: "2-digit", timeZone: "Europe/Kyiv" },
    language,
  );
  if (month.format(start) === month.format(end))
    return `${dayOnly.format(start)}–${day.format(end)}`;
  return `${day.format(start)}–${day.format(end)}`;
}

/** A day for people: «18 грудня». */
export function shortDate(value: string, language?: Language): string {
  return dateFormat(
    { day: "numeric", month: "long", timeZone: "Europe/Kyiv" },
    language,
  ).format(new Date(value));
}
