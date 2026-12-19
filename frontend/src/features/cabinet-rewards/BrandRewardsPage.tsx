import { useQuery } from "@tanstack/react-query";
import { Link } from "react-router";
import { getCabinetRewards } from "../../api/client";
import type { CabinetRewards, RewardBadge } from "../../api/types";
import { useDocumentTitle } from "../../shared/documentTitle";
import { errorMessage } from "../../shared/errors";
import { useBlockingQuery } from "../../shared/HedgehogScreen/blockingLoad";
import { CrownIcon, MedalIcon, SparkleIcon } from "../../shared/icons";
import { rewardsTexts as t } from "../../shared/messages";
import { awardLabel, AwardChipView } from "../../shared/RewardBadge/AwardChip";
import {
  badgeBar,
  decimal,
  shortDate,
  tierBar,
  weekBars,
  weekRange,
  type Bar,
} from "./rewardsProgress";
import css from "./BrandRewards.module.css";

/**
 * /brand/rewards (ADR-0037): the brand's level and feed boost, a bar to the next level, to
 * «Бренд тижня» of this week and to every badge, with what is still missing («ще 4 продажі»),
 * the history of its weeks as «Бренд тижня» and the commission discount that is coming.
 */

export const cabinetRewardsKey = ["cabinet-rewards"] as const;

export function BrandRewardsPage() {
  useDocumentTitle(`${t.title} — FULLA`);
  const rewards = useQuery({
    queryKey: cabinetRewardsKey,
    queryFn: getCabinetRewards,
  });
  useBlockingQuery(rewards);
  if (rewards.isError) return <p role="alert">{errorMessage(rewards.error)}</p>;
  if (rewards.data === undefined) return <p role="status">{t.loading}</p>;
  return <BrandRewardsView rewards={rewards.data} />;
}

/** The page without hooks but useId (the tests render it in node). */
export function BrandRewardsView({ rewards }: { rewards: CabinetRewards }) {
  const week = weekBars(rewards.brandOfWeek);
  return (
    <section className={css.page} aria-labelledby="rewards-title">
      <header className={css.head}>
        <h1 id="rewards-title" className={css.title}>
          {t.title}
        </h1>
        <p className={css.lead}>{t.intro}</p>
        <Link to="/brand/rewards/how" className={css.howLink}>
          {t.howLink} →
        </Link>
      </header>

      <div className={css.grid}>
        {/* The level */}
        <article className={css.card} data-tier={rewards.tier}>
          <h2 className={css.cardTitle}>
            <MedalIcon className={css.cardIcon} />
            {t.level}
          </h2>
          <p className={css.tier}>{t.tiers[rewards.tier]}</p>
          <p className={css.muted}>{t.boost(decimal(rewards.feedBoost))}</p>
          {rewards.newBrandUntil !== undefined && (
            <p className={css.note}>
              {t.newBrandUntil(shortDate(rewards.newBrandUntil))}
            </p>
          )}
          {rewards.nextTier === undefined ? (
            <p className={css.done}>{t.topLevel}</p>
          ) : (
            <>
              <ProgressBar
                label={t.nextLevel(t.tiers[rewards.nextTier.tier])}
                count={`${rewards.nextTier.orders} / ${rewards.nextTier.ordersNeeded}`}
                bar={tierBar(rewards.nextTier)}
              />
              {rewards.nextTier.ratingNeeded !== undefined && (
                <p className={css.muted}>
                  {t.ratingNeeded(decimal(rewards.nextTier.ratingNeeded))}
                  {" · "}
                  {rewards.nextTier.rating === undefined
                    ? t.noRating
                    : t.currentRating(decimal(rewards.nextTier.rating))}
                </p>
              )}
            </>
          )}
          <p className={css.soon}>
            <SparkleIcon className={css.soonIcon} />
            {t.soon}
          </p>
        </article>

        {/* «Бренд тижня» of this week */}
        <article
          className={css.card}
          data-current={rewards.brandOfWeek.current ? "" : undefined}
        >
          <h2 className={css.cardTitle}>
            <CrownIcon className={css.cardIcon} />
            {t.weekTitle}
          </h2>
          {rewards.brandOfWeek.current && (
            <p className={css.done}>{t.weekCurrent}</p>
          )}
          {!rewards.brandOfWeek.eligible ? (
            <p className={css.muted}>{t.weekNotEligible}</p>
          ) : (
            <>
              <p className={css.muted}>
                {t.weekProgress(
                  rewards.brandOfWeek.orders,
                  rewards.brandOfWeek.items,
                )}
              </p>
              <ProgressBar
                label={t.weekTitle}
                count={`${rewards.brandOfWeek.orders} / ${rewards.brandOfWeek.leaderOrders + 1}`}
                bar={week.orders}
                doneLine={t.weekLead}
              />
              <ProgressBar
                label={t.more.weekItems(rewards.brandOfWeek.minItems)}
                hideLabel
                count={`${rewards.brandOfWeek.items} / ${rewards.brandOfWeek.minItems}`}
                bar={week.items}
              />
            </>
          )}
          <p className={css.muted}>
            {t.weekEnds(shortDate(rewards.brandOfWeek.weekEndsAt))}
          </p>
        </article>
      </div>

      {/* The badges */}
      <h2 className={css.sectionTitle}>{t.badgesTitle}</h2>
      <ul className={css.badges}>
        {rewards.badges.map((badge) => (
          <BadgeCard key={badge.badge} progress={badge} />
        ))}
      </ul>

      {/* The history */}
      <h2 className={css.sectionTitle}>{t.historyTitle}</h2>
      {rewards.history.length === 0 ? (
        <p className={css.muted}>{t.historyEmpty}</p>
      ) : (
        <ul className={css.history}>
          {rewards.history.map((win) => (
            <li key={win.startsAt} data-revoked={win.revoked ? "" : undefined}>
              <CrownIcon className={css.historyIcon} />
              <span>{t.historyItem(weekRange(win.startsAt, win.endsAt))}</span>
              {win.revoked && (
                <span className={css.revokedTag}>{t.historyRevoked}</span>
              )}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

function BadgeCard({
  progress,
}: {
  progress: CabinetRewards["badges"][number];
}) {
  const bar = badgeBar(progress);
  const name = awardLabel(progress.badge);
  return (
    <li
      className={css.badgeCard}
      data-earned={progress.earned && !progress.revoked ? "" : undefined}
    >
      <div className={css.badgeHead}>
        <AwardChipView kind={progress.badge} />
        {progress.earned && !progress.revoked && (
          <span className={css.earned}>{t.earned}</span>
        )}
      </div>
      <p className={css.rule}>{t.badgeHints[progress.badge]}</p>
      {progress.revoked ? (
        <p className={css.revoked}>
          {t.revoked(
            progress.revokedUntil === undefined
              ? ""
              : shortDate(progress.revokedUntil),
          )}
        </p>
      ) : (
        <ProgressBar
          label={name}
          hideLabel
          count={sampleCount(progress)}
          bar={bar}
        />
      )}
    </li>
  );
}

/** «7 / 10» of the badge's sample (reviews, orders, questions, items). */
function sampleCount(progress: CabinetRewards["badges"][number]): string {
  return `${Math.min(progress.sample, progress.minSample)} / ${progress.minSample}`;
}

/**
 * A progress bar (role="progressbar", 0–100) in FULLA's gold on cream, the count on the right,
 * and «ще …» under it; `doneLine` once nothing is missing.
 */
export function ProgressBar({
  label,
  count,
  bar,
  hideLabel = false,
  doneLine,
}: {
  label: string;
  count: string;
  bar: Bar;
  hideLabel?: boolean;
  doneLine?: string;
}) {
  const percent = Math.round(bar.share * 100);
  const line = bar.done ? (doneLine ?? null) : bar.line;
  return (
    <div className={css.progress}>
      <div className={css.progressHead}>
        {!hideLabel && <span className={css.progressLabel}>{label}</span>}
        <span className={css.progressCount}>{count}</span>
      </div>
      <div
        className={css.track}
        role="progressbar"
        aria-label={label}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={percent}
        aria-valuetext={line ?? `${percent}%`}
      >
        <span
          className={css.fill}
          data-done={bar.done ? "" : undefined}
          style={{ width: `${percent}%` }}
        />
      </div>
      {line !== null && (
        <p className={bar.done ? css.done : css.missing}>{line}</p>
      )}
    </div>
  );
}

/** /brand/rewards/how: the open rules, the same numbers as the server's RewardRules. */
export function BrandRewardsHowPage() {
  useDocumentTitle(`${t.howTitle} — FULLA`);
  return <BrandRewardsHowView />;
}

const BADGES: readonly RewardBadge[] = [
  "BUYERS_FAVORITE",
  "FAST_SHIPPING",
  "FAST_REPLIES",
  "FEW_RETURNS",
];

export function BrandRewardsHowView() {
  return (
    <section className={css.page} aria-labelledby="rewards-how-title">
      <Link to="/brand/rewards" className={css.howLink}>
        {t.backToRewards}
      </Link>
      <header className={css.head}>
        <h1 id="rewards-how-title" className={css.title}>
          {t.howTitle}
        </h1>
        <p className={css.lead}>{t.howIntro}</p>
      </header>
      <div className={css.rules}>
        <RuleBlock title={t.howCountsTitle} items={t.howCounts} />
        <RuleBlock title={t.howWeekTitle} items={t.howWeek} />
        <article className={css.card}>
          <h2 className={css.cardTitle}>{t.howBadgesTitle}</h2>
          <ul className={css.ruleList}>
            {BADGES.map((badge) => (
              <li key={badge}>
                <strong>{t.badges[badge]}</strong> — {t.badgeHints[badge]}.
              </li>
            ))}
          </ul>
        </article>
        <RuleBlock title={t.howLevelsTitle} items={t.howLevels} />
        <article className={css.card}>
          <p className={css.ruleText}>{t.howFeed}</p>
        </article>
        <RuleBlock title={t.howRemovalTitle} items={[t.howRemoval]} />
        <p className={css.soon}>
          <SparkleIcon className={css.soonIcon} />
          {t.soon}
        </p>
      </div>
    </section>
  );
}

function RuleBlock({
  title,
  items,
}: {
  title: string;
  items: readonly string[];
}) {
  return (
    <article className={css.card}>
      <h2 className={css.cardTitle}>{title}</h2>
      <ul className={css.ruleList}>
        {items.map((item) => (
          <li key={item}>{item}</li>
        ))}
      </ul>
    </article>
  );
}
