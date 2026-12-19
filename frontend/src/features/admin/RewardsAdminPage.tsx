import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useId, useState, type FormEvent } from "react";
import type {
  AdminBrandRewards,
  AdminRewards,
  RewardKind,
} from "../../api/types";
import { useDocumentTitle } from "../../shared/documentTitle";
import { errorMessage } from "../../shared/errors";
import { CrownIcon } from "../../shared/icons";
import { rewardsTexts as t } from "../../shared/messages";
import { formatPrice } from "../../shared/price";
import { AwardChipView } from "../../shared/RewardBadge/AwardChip";
import css from "../cabinet-rewards/BrandRewards.module.css";
import {
  decimal,
  shortDate,
  weekRange,
} from "../cabinet-rewards/rewardsProgress";
import { adminRewardsKey, getAdminRewards, revokeReward } from "./api";
import own from "./RewardsAdmin.module.css";

/**
 * «Нагороди» of the administrator (ADR-0037): /admin/rewards — the current «Бренд тижня», every
 * brand's level and badges with the numbers behind them, and a manual removal with a reason
 * (for 30 days; the server refuses a reward the brand doesn't hold).
 */

/** A reason: 1–500 characters, as the server checks it. */
export const MAX_REASON = 500;

export function AdminRewardsPage() {
  useDocumentTitle(`${t.adminTitle} — FULLA`);
  const queryClient = useQueryClient();
  const rewards = useQuery({
    queryKey: adminRewardsKey,
    queryFn: getAdminRewards,
  });
  const revoke = useMutation({
    mutationFn: (input: {
      brandId: string;
      reward: RewardKind;
      reason: string;
    }) =>
      revokeReward(input.brandId, {
        reward: input.reward,
        reason: input.reason,
      }),
    onSuccess: (data) => queryClient.setQueryData(adminRewardsKey, data),
  });
  if (rewards.isError) return <p role="alert">{errorMessage(rewards.error)}</p>;
  if (rewards.data === undefined) return <p role="status">{t.loading}</p>;
  return (
    <AdminRewardsView
      rewards={rewards.data}
      busy={revoke.isPending}
      error={revoke.isError ? errorMessage(revoke.error) : null}
      onRevoke={(brandId, reward, reason, done) =>
        revoke.mutate({ brandId, reward, reason }, { onSuccess: done })
      }
    />
  );
}

/** What can be removed from a brand: its badges, its level above NEW, «Бренд тижня» now. */
export function removableRewards(
  brand: AdminBrandRewards,
  rewards: AdminRewards,
): RewardKind[] {
  const kinds: RewardKind[] = [];
  if (rewards.brandOfWeek?.brandId === brand.brandId)
    kinds.push("BRAND_OF_WEEK");
  if (brand.tier !== "NEW") kinds.push("TIER");
  kinds.push(...brand.badges);
  return kinds;
}

export function AdminRewardsView({
  rewards,
  busy = false,
  error = null,
  onRevoke = () => {},
}: {
  rewards: AdminRewards;
  busy?: boolean;
  error?: string | null;
  onRevoke?: (
    brandId: string,
    reward: RewardKind,
    reason: string,
    done: () => void,
  ) => void;
}) {
  const week = rewards.brandOfWeek;
  return (
    <section className={css.page} aria-labelledby="admin-rewards-title">
      <header className={css.head}>
        <h1 id="admin-rewards-title" className={css.title}>
          {t.adminTitle}
        </h1>
      </header>

      <article className={css.card} data-current={week ? "" : undefined}>
        <h2 className={css.cardTitle}>
          <CrownIcon className={css.cardIcon} />
          {t.adminWeek}
        </h2>
        {week === undefined ? (
          <p className={css.muted}>{t.adminNoWeek}</p>
        ) : (
          <>
            <p className={css.tier}>{week.brandName}</p>
            <p className={css.muted}>
              {weekRange(week.startsAt, week.endsAt)} ·{" "}
              {t.adminWeekNumbers(
                week.completedOrders,
                week.items,
                formatPrice(week.amountUah),
              )}
            </p>
          </>
        )}
      </article>

      <h2 className={css.sectionTitle}>{t.adminBrands}</h2>
      {error !== null && <p role="alert">{error}</p>}
      {rewards.brands.length === 0 ? (
        <p className={css.muted}>{t.adminEmpty}</p>
      ) : (
        <ul className={css.badges}>
          {rewards.brands.map((brand) => (
            <AdminBrandCard
              key={brand.brandId}
              brand={brand}
              removable={removableRewards(brand, rewards)}
              busy={busy}
              onRevoke={(reward, reason, done) =>
                onRevoke(brand.brandId, reward, reason, done)
              }
            />
          ))}
        </ul>
      )}
    </section>
  );
}

function AdminBrandCard({
  brand,
  removable,
  busy,
  onRevoke,
}: {
  brand: AdminBrandRewards;
  removable: readonly RewardKind[];
  busy: boolean;
  onRevoke: (reward: RewardKind, reason: string, done: () => void) => void;
}) {
  const [open, setOpen] = useState(false);
  const n = brand.numbers;
  return (
    <li className={css.badgeCard}>
      <div className={css.badgeHead}>
        <strong>{brand.brandName}</strong>
        <span className={css.muted}>
          {t.tiers[brand.tier]} · ×{decimal(brand.feedBoost)}
        </span>
      </div>
      {brand.badges.length === 0 && brand.tier === "NEW" ? (
        <p className={css.muted}>{t.adminNoBadges}</p>
      ) : (
        <ul className={own.chips}>
          {brand.tier !== "NEW" && (
            <li>
              <AwardChipView kind={brand.tier} size="sm" />
            </li>
          )}
          {brand.badges.map((badge) => (
            <li key={badge}>
              <AwardChipView kind={badge} size="sm" />
            </li>
          ))}
        </ul>
      )}
      <p className={css.muted}>
        {t.adminNumbers(n.completedOrders90d, n.verifiedReviews)}
        {n.ratingAverage !== null && ` · ★ ${decimal(n.ratingAverage)}`}
      </p>
      {brand.revocations.length > 0 && (
        <ul className={own.revocations}>
          {brand.revocations.map((r) => (
            <li key={`${r.reward}-${r.createdAt}`}>
              <strong>{t.adminKinds[r.reward]}</strong> —{" "}
              {t.adminRevokedUntil(shortDate(r.until))}: {r.reason}
            </li>
          ))}
        </ul>
      )}
      {removable.length > 0 &&
        (open ? (
          <RevokeForm
            brandName={brand.brandName}
            kinds={removable}
            busy={busy}
            onCancel={() => setOpen(false)}
            onSubmit={(reward, reason) =>
              onRevoke(reward, reason, () => setOpen(false))
            }
          />
        ) : (
          <button
            type="button"
            className={own.revokeButton}
            onClick={() => setOpen(true)}
          >
            {t.adminRevoke}
          </button>
        ))}
    </li>
  );
}

function RevokeForm({
  brandName,
  kinds,
  busy,
  onCancel,
  onSubmit,
}: {
  brandName: string;
  kinds: readonly RewardKind[];
  busy: boolean;
  onCancel: () => void;
  onSubmit: (reward: RewardKind, reason: string) => void;
}) {
  const id = useId();
  const [reward, setReward] = useState<RewardKind>(kinds[0]!);
  const [reason, setReason] = useState("");
  const trimmed = reason.trim();
  const valid = trimmed.length >= 1 && trimmed.length <= MAX_REASON;
  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (valid) onSubmit(reward, trimmed);
  };
  return (
    <form
      className={own.form}
      onSubmit={submit}
      aria-label={t.adminRevokeTitle(brandName)}
    >
      <label className={own.field} htmlFor={`${id}-reward`}>
        <span>{t.adminReward}</span>
        <select
          id={`${id}-reward`}
          className={own.input}
          value={reward}
          onChange={(e) => setReward(e.target.value as RewardKind)}
        >
          {kinds.map((kind) => (
            <option key={kind} value={kind}>
              {t.adminKinds[kind]}
            </option>
          ))}
        </select>
      </label>
      <label className={own.field} htmlFor={`${id}-reason`}>
        <span>{t.adminReason}</span>
        <textarea
          id={`${id}-reason`}
          className={own.input}
          rows={3}
          maxLength={MAX_REASON}
          required
          value={reason}
          aria-describedby={`${id}-hint`}
          onChange={(e) => setReason(e.target.value)}
        />
        <small id={`${id}-hint`} className={css.muted}>
          {t.adminReasonHint}
        </small>
      </label>
      <div className={own.actions}>
        <button type="submit" className={own.confirm} disabled={!valid || busy}>
          {t.adminConfirm}
        </button>
        <button type="button" className={own.cancel} onClick={onCancel}>
          {t.adminCancel}
        </button>
      </div>
    </form>
  );
}
