import { useQuery } from "@tanstack/react-query";
import { useMemo, useState } from "react";
import { Link } from "react-router";
import { getRecommendations, postRecommendations } from "../../api/client";
import type { FeedCard, RecommendationRow } from "../../api/types";
import { useBuyerSession } from "../../shared/buyerSession";
import {
  showFavoritesLimit,
  useFavoritesLimit,
} from "../../shared/favoritesLimit";
import { rememberedSection, useSectionChoice } from "../../shared/genders";
import { forYouTexts as t } from "../../shared/messages";
import { ProductTile } from "../../shared/ProductCard/ProductTile";
import {
  favoriteList,
  toggleFavorite,
  useProductList,
} from "../../shared/productLists";
import { ProductModal } from "../../shared/SavedProducts/ProductModal";
import { loadFeedProgress } from "../feed/session";
import hedgehogIcon from "../../assets/brand/fulla-hedgehog-icon.png";
import {
  allUrl,
  brandInitial,
  guestRequest,
  recommendationsKey,
} from "./forYouRules";
import styles from "./ForYou.module.css";

/**
 * «Для тебе» on /favorites: rows like «Бо тобі сподобались …» (GET / POST /api/recommendations).
 * A buyer's rows come from the account; a guest sends the likes and skips of this browser. A
 * like anywhere asks again (the liked IDs are in the query key); a purchase invalidates it.
 */
export function ForYou({
  hiddenTitle = true,
}: {
  /** false on /for-you, whose own visible title says the same. */
  hiddenTitle?: boolean;
} = {}) {
  const session = useBuyerSession();
  const saved = useProductList(favoriteList);
  const likedIds = useMemo(() => saved.map((item) => item.id), [saved]);
  const gender = rememberedSection(useSectionChoice());
  const who = session.isLoggedIn ? "buyer" : "guest";
  const query = useQuery({
    queryKey: recommendationsKey(who, likedIds, gender),
    queryFn: () =>
      who === "buyer"
        ? getRecommendations(gender)
        : postRecommendations(
            guestRequest(likedIds, loadFeedProgress().viewedIds),
            gender,
          ),
    enabled: !session.isPending,
    staleTime: 60_000,
    placeholderData: (previous) => previous,
  });
  const { limit } = useFavoritesLimit();
  const [open, setOpen] = useState<FeedCard | null>(null);
  const favoriteIds = useMemo(() => new Set(likedIds), [likedIds]);

  return (
    <>
      {/* The page's title for screen readers; the tab above says the same. */}
      {hiddenTitle && <h1 className={styles.hiddenTitle}>{t.forYouTab}</h1>}
      <ForYouView
        rows={query.data?.rows ?? null}
        failed={query.isError}
        favoriteIds={favoriteIds}
        onOpen={setOpen}
        onLike={(card) => {
          if (toggleFavorite(card, favoriteList, limit) === "limit") {
            showFavoritesLimit();
          }
        }}
      />
      <ProductModal product={open} onClose={() => setOpen(null)} />
    </>
  );
}

/**
 * Hook-free markup of «Для тебе» (the tests call it in node). `rows` null = still loading; [] or
 * a failed request = the empty state with the hedgehog and «До стрічки».
 */
export function ForYouView({
  rows,
  failed = false,
  favoriteIds,
  onOpen,
  onLike,
}: {
  rows: readonly RecommendationRow[] | null;
  failed?: boolean;
  favoriteIds: ReadonlySet<string>;
  onOpen: (card: FeedCard) => void;
  onLike: (card: FeedCard) => void;
}) {
  if (rows === null && !failed) {
    return (
      <p className={styles.loading} role="status">
        <span className={styles.spinner} aria-hidden="true" />
        {t.loading}
      </p>
    );
  }
  if (rows === null || rows.length === 0) {
    return (
      <div className={styles.empty} data-for-you-empty="">
        <img
          src={hedgehogIcon}
          alt=""
          aria-hidden="true"
          className={styles.emptyIcon}
          draggable={false}
        />
        <p className={styles.emptyText}>{t.empty}</p>
        <Link to="/feed" className={styles.toFeed}>
          {t.toFeed}
        </Link>
      </div>
    );
  }
  return (
    <div className={styles.rows}>
      {rows.map((row, index) => (
        <RowView
          key={`${row.kind}-${row.sourceProduct?.id ?? row.brandName ?? index}`}
          row={row}
          index={index}
          favoriteIds={favoriteIds}
          onOpen={onOpen}
          onLike={onLike}
        />
      ))}
    </div>
  );
}

function RowView({
  row,
  index,
  favoriteIds,
  onOpen,
  onLike,
}: {
  row: RecommendationRow;
  index: number;
  favoriteIds: ReadonlySet<string>;
  onOpen: (card: FeedCard) => void;
  onLike: (card: FeedCard) => void;
}) {
  const titleId = `for-you-row-${index}`;
  return (
    <section
      className={styles.row}
      aria-labelledby={titleId}
      data-row-kind={row.kind}
    >
      <div className={styles.rowHead}>
        <RowMark row={row} />
        <div className={styles.rowText}>
          <h2 id={titleId} className={styles.rowTitle}>
            {row.title}
          </h2>
          <p className={styles.rowSubtitle}>{row.subtitle}</p>
        </div>
        <Link
          to={allUrl(row)}
          className={styles.all}
          aria-label={t.allLabel(row.title)}
          data-row-all=""
        >
          {t.all}
        </Link>
      </div>
      <ul className={styles.cards} aria-label={t.rowLabel(row.title)}>
        {row.items.map((card) => (
          <li key={card.id} className={styles.card}>
            <ProductTile
              card={card}
              heart={{
                pressed: favoriteIds.has(card.id),
                label: t.like(card.name),
                onToggle: () => onLike(card),
              }}
              onOpen={() => onOpen(card)}
            />
          </li>
        ))}
      </ul>
    </section>
  );
}

/** Left of the title: the thing the row is about, or the brand's round logo (its letter without one). */
function RowMark({ row }: { row: RecommendationRow }) {
  if (row.kind === "BRAND") {
    return row.brandLogoUrl !== undefined ? (
      <img
        src={row.brandLogoUrl}
        alt=""
        aria-hidden="true"
        className={styles.logo}
        data-row-logo=""
      />
    ) : (
      <span className={styles.logo} aria-hidden="true" data-row-logo="">
        {brandInitial(row.brandName)}
      </span>
    );
  }
  if (row.sourceProduct === undefined) return null;
  return (
    <img
      src={row.sourceProduct.photoUrl}
      alt=""
      aria-hidden="true"
      className={styles.thumb}
      data-row-thumb=""
    />
  );
}
