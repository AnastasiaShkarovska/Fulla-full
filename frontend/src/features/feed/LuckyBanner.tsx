import { useCallback, useEffect, useState } from "react";
import { getLuckyOffer, postLuckySwipe } from "../../api/client";
import type { LuckyOffer } from "../../api/types";
import { discountTexts as t } from "../../shared/messages";
import styles from "./LuckyBanner.module.css";

/** The time left as «ГГ:ХХ:СС» («00:09:59»); never negative. */
export function formatCountdown(ms: number): string {
  const total = Math.max(0, Math.floor(ms / 1000));
  const hours = Math.floor(total / 3600);
  const minutes = Math.floor((total % 3600) / 60);
  const seconds = total % 60;
  const two = (n: number) => String(n).padStart(2, "0");
  return `${two(hours)}:${two(minutes)}:${two(seconds)}`;
}

/** Whether the banner is shown over this card at `now`: its own offer that has not ended. */
export function luckyOfferFor(
  offer: LuckyOffer | null,
  cardId: string | null,
  now: number,
): LuckyOffer | null {
  if (offer === null || cardId === null || offer.productId !== cardId) {
    return null;
  }
  const end = Date.parse(offer.expiresAt);
  return Number.isNaN(end) || end <= now ? null : offer;
}

/** Hook-free markup (the tests render it in node). */
export function LuckyBannerView({
  percent,
  remainingMs,
}: {
  percent: number;
  remainingMs: number;
}) {
  return (
    <div className={styles.banner} role="status" data-lucky-banner="">
      <span>{t.luckyBanner(percent)}</span>
      <span className={styles.timer}>
        <span className={styles.visuallyHidden}>{t.luckyTimerLabel} </span>
        {formatCountdown(remainingMs)}
      </span>
    </div>
  );
}

/**
 * «🍀 Щасливий свайп! Ще −10% лише для тебе» with a live countdown to `expiresAt`, over the
 * card the offer is for. Gone by itself when the time is up.
 */
export function LuckyBanner({
  offer,
  cardId,
}: {
  offer: LuckyOffer | null;
  cardId: string | null;
}) {
  const [now, setNow] = useState(() => Date.now());
  const shown = luckyOfferFor(offer, cardId, now);
  useEffect(() => {
    if (shown === null) return;
    const timer = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, [shown]);
  if (shown === null) return null;
  return (
    <LuckyBannerView
      percent={shown.percent}
      remainingMs={Date.parse(shown.expiresAt) - now}
    />
  );
}

/**
 * «Щасливий свайп» of a logged-in buyer (never a guest): the active offer (GET at the start)
 * and `ask(nextId)` after each like / skip (POST /api/feed/lucky with the next card's id). A
 * failed request changes nothing: the feed never waits for it.
 */
export function useLuckySwipe(isBuyer: boolean) {
  const [offer, setOffer] = useState<LuckyOffer | null>(null);
  useEffect(() => {
    // A guest never asks (the offer is shown as null for a guest below).
    if (!isBuyer) return;
    let cancelled = false;
    getLuckyOffer()
      .then((response) => {
        if (!cancelled) setOffer(response.offer);
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [isBuyer]);
  const ask = useCallback(
    (nextId: string) => {
      if (!isBuyer) return;
      postLuckySwipe(nextId)
        .then((response) => setOffer(response.offer))
        .catch(() => undefined);
    },
    [isBuyer],
  );
  return { offer: isBuyer ? offer : null, ask };
}
