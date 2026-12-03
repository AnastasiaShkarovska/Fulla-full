import type { Ref } from "react";
import type { FeedCard } from "../../api/types";
import { catalogTexts as t } from "../../shared/messages.uk";
import {
  FAVORITES_LIMIT_GUEST,
  showFavoritesLimit,
} from "../../shared/favoritesLimit";
import { toggleFavorite } from "../../shared/productLists";
import { cardRevealDelay, useReveal } from "../../shared/reveal";
import { ProductCard } from "../../shared/ProductCard/ProductCard";
import { reportBrokenPhoto } from "../../shared/brokenPhotos";
import styles from "./CatalogTile.module.css";

interface CatalogTileProps {
  card: FeedCard;
  isFavorite: boolean;
  /** Place in the grid (reading order): sets the entrance-animation stagger on page load. */
  index: number;
  /** Opens the full card (CatalogPage puts ?product=<id> in the URL). */
  onOpen?: (card: FeedCard) => void;
  /** «Вподобане» limit of the person (CatalogPage: useFavoritesLimit); a guest's by default. */
  favoritesLimit?: number;
  /** «Магазин у Львові» (catalog.ts storeBadge); null = none. */
  storeBadge?: string | null;
}

/**
 * The heart's action, shared by the tile and the full card (one state, one limit): likes or
 * unlikes; over the «Вподобане» limit nothing changes and the dialog explains why.
 */
export function likeFromCatalog(card: FeedCard, limit: number) {
  if (toggleFavorite(card, undefined, limit) === "limit") {
    showFavoritesLimit();
  }
}

/**
 * A product in the catalogue grid (catalogue, brand page, search): the ONE ProductCard
 * (NFR-17) in its tile layout, so it shows the same fields as the swipe feed and «Вподобане» —
 * photo with ♥, name with its colours, brand, price, sizes with the availability line
 * («Перевернути» and «Перейти на сайт бренду» are only on the back). The brand name
 * links to the clothes of that brand (/?brand=<key>). A click anywhere else on the front opens
 * the full card. The brand logo is never shown to buyers.
 */
export function CatalogTile({
  card,
  isFavorite,
  index,
  favoritesLimit = FAVORITES_LIMIT_GUEST,
  storeBadge,
  onOpen,
}: CatalogTileProps) {
  // Rises into place when it scrolls into view; cards visible on load go in reading order.
  const revealRef = useReveal<HTMLDivElement>(cardRevealDelay(index), true);
  return (
    <CatalogTileView
      card={card}
      isFavorite={isFavorite}
      onOpen={onOpen}
      // Over the limit the heart stays empty and the dialog explains why.
      onLike={() => likeFromCatalog(card, favoritesLimit)}
      revealRef={revealRef}
      storeBadge={storeBadge}
      // A photo that does not load: the catalogue leaves the tile out (no «Фото недоступне»).
      onPhotoError={() => reportBrokenPhoto(card.id)}
    />
  );
}

/** Hook-free markup of a tile (rendered by tests without a DOM). */
export function CatalogTileView({
  card,
  isFavorite,
  onOpen,
  onLike,
  revealRef,
  storeBadge,
  onPhotoError,
}: {
  card: FeedCard;
  isFavorite: boolean;
  onOpen?: (card: FeedCard) => void;
  onLike: () => void;
  revealRef?: Ref<HTMLDivElement>;
  storeBadge?: string | null;
  onPhotoError?: () => void;
}) {
  return (
    <div ref={revealRef} className={styles.tile}>
      <ProductCard
        card={card}
        layout="tile"
        heart={{
          pressed: isFavorite,
          label: t.favoriteLabel(card.name),
          onToggle: onLike,
        }}
        onOpen={onOpen === undefined ? undefined : () => onOpen(card)}
        storeBadge={storeBadge}
        onPhotoError={onPhotoError}
      />
    </div>
  );
}

/** Grey stub of a tile while the catalogue loads. */
export function CatalogTileSkeleton() {
  return (
    <div className={styles.skeleton} aria-hidden="true">
      <div className={styles.skeletonPhoto} />
      <div className={styles.skeletonLine} />
      <div className={`${styles.skeletonLine} ${styles.skeletonLineShort}`} />
    </div>
  );
}
