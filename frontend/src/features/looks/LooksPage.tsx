import { useMemo, useState } from "react";
import { Link } from "react-router";
import type { FeedCard } from "../../api/types";
import {
  useBrokenPhotoIds,
  withoutBrokenPhotos,
} from "../../shared/brokenPhotos";
import { lookHref } from "../../shared/CatalogMenu/catalogMenuRules";
import { useFeed } from "../../shared/feedQuery";
import { useBlockingQuery } from "../../shared/HedgehogScreen/blockingLoad";
import { feedRankingTexts, looksTexts as t } from "../../shared/messages";
import type { CollectionTheme } from "../feed/feedRules";
import { fitsTheme } from "./outfit";
import { activeLooks, lookCover, lookItems, seasonOfUtc } from "./rotation";
import styles from "./LooksPage.module.css";

const NO_CARDS: readonly FeedCard[] = [];
/** Small photos of a look's things under its cover. */
const THINGS_SHOWN = 3;

export interface LookTile {
  theme: CollectionTheme;
  cover: FeedCard | null;
  things: FeedCard[];
  items: number;
  brands: number;
}

/** The looks of `date` in the rotation's order, each with its cover and first things. */
export function lookTiles(cards: readonly FeedCard[], date: Date): LookTile[] {
  return activeLooks(date, seasonOfUtc(date), cards).map((theme) => {
    const fitting = cards.filter((card) => fitsTheme(card, theme));
    const cover = lookCover(theme, date, cards);
    return {
      theme,
      cover,
      things: lookItems(theme, date, cards)
        .filter((card) => card.id !== cover?.id && card.photoUrl !== "")
        .slice(0, THINGS_SHOWN),
      items: fitting.length,
      brands: new Set(fitting.map((card) => card.brandName)).size,
    };
  });
}

/**
 * «Образи» (/looks, ADR-0031 п. 8): every look of these 3 days, in the rotation's order
 * (features/looks/rotation.ts) — the same for everyone, new every 3 days.
 */
export function LooksPage() {
  const feed = useFeed();
  useBlockingQuery(feed);
  const brokenPhotos = useBrokenPhotoIds();
  const [now] = useState(() => new Date());
  const items = feed.data?.items ?? NO_CARDS;
  const tiles = useMemo(
    () => lookTiles(withoutBrokenPhotos(items, brokenPhotos), now),
    [items, brokenPhotos, now],
  );
  return (
    <LooksView
      status={feed.status}
      tiles={tiles}
      onRetry={() => void feed.refetch()}
    />
  );
}

/** Hook-free part of the page. */
export function LooksView({
  status,
  tiles,
  onRetry,
}: {
  status: "pending" | "error" | "success";
  tiles: readonly LookTile[];
  onRetry: () => void;
}) {
  return (
    <section className={styles.page} aria-labelledby="looks-title">
      <header className={styles.header}>
        <h1 id="looks-title" className={styles.title}>
          {t.title}
        </h1>
        <p className={styles.subtitle}>{t.subtitle}</p>
      </header>

      {status === "pending" && (
        <p className={styles.message} role="status">
          {t.loading}
        </p>
      )}
      {status === "error" && (
        <div className={styles.message}>
          <p role="alert">{t.error}</p>
          <button type="button" className={styles.button} onClick={onRetry}>
            {t.retry}
          </button>
        </div>
      )}
      {status === "success" && tiles.length === 0 && (
        <div className={styles.message}>
          <p>{t.empty}</p>
          <Link to="/" className={styles.button}>
            {t.emptyLink}
          </Link>
        </div>
      )}
      {status === "success" && tiles.length > 0 && (
        <ul className={styles.grid}>
          {tiles.map((tile) => (
            <li key={tile.theme.key}>
              <LookTileView tile={tile} />
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

function LookTileView({ tile }: { tile: LookTile }) {
  const title = feedRankingTexts.collections[tile.theme.key] ?? tile.theme.key;
  return (
    <article className={styles.look} data-look={tile.theme.key}>
      <Link
        to={lookHref(tile.theme)}
        className={styles.lookLink}
        aria-label={t.swipeLabel(title)}
      >
        <div className={styles.cover}>
          {tile.cover !== null && (
            <img src={tile.cover.photoUrl} alt="" loading="lazy" />
          )}
        </div>
        <h2 className={styles.lookTitle}>{title}</h2>
        <p className={styles.meta}>{t.count(tile.items, tile.brands)}</p>
        {tile.things.length > 0 && (
          <ul className={styles.things} aria-hidden="true">
            {tile.things.map((card) => (
              <li key={card.id}>
                <img src={card.photoUrl} alt="" loading="lazy" />
              </li>
            ))}
          </ul>
        )}
        <span className={styles.swipe}>{t.swipe} →</span>
      </Link>
    </article>
  );
}
