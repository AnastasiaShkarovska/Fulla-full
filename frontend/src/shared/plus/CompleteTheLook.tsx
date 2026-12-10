import { useQuery } from "@tanstack/react-query";
import { useId } from "react";
import { getCompleteTheLook } from "../../api/client";
import type { FeedCard } from "../../api/types";
import { showFavoritesLimit, useFavoritesLimit } from "../favoritesLimit";
import { plusTexts as t } from "../messages.uk";
import { ProductTile } from "../ProductCard/ProductTile";
import { favoriteList, toggleFavorite, useProductList } from "../productLists";
import styles from "./TryOn.module.css";

/** The query of «Доповни образ» for one product: kept for 5 minutes, the row never jumps. */
export const completeTheLookKey = (productId: string) =>
  ["complete-the-look", productId] as const;

/**
 * «Доповни образ» under the try-on picture: things that go with the one tried on
 * (GET /api/products/{id}/complete-the-look). Shown while the picture is still loading; nothing
 * at all when nothing goes with it (or the request fails).
 */
export function CompleteTheLook({
  product,
  onTryOn,
  onOpen,
}: {
  product: FeedCard;
  /** «Приміряти» on a suggestion: the window tries that one on with the same photo. */
  onTryOn: (card: FeedCard) => void;
  /** A click on a suggestion: its open card (?product=). */
  onOpen: (card: FeedCard) => void;
}) {
  const query = useQuery({
    queryKey: completeTheLookKey(product.id),
    queryFn: () => getCompleteTheLook(product.id),
    staleTime: 5 * 60_000,
    retry: false,
  });
  const favorites = useProductList(favoriteList);
  const { limit } = useFavoritesLimit();
  const favoriteIds = new Set(favorites.map((item) => item.id));
  return (
    <CompleteTheLookView
      productName={product.name}
      items={query.data?.items ?? []}
      favoriteIds={favoriteIds}
      onLike={(card) => {
        // Like the catalogue's ♥: a second click unlikes; over the limit the dialog explains.
        if (toggleFavorite(card, favoriteList, limit) === "limit") {
          showFavoritesLimit();
        }
      }}
      onTryOn={onTryOn}
      onOpen={onOpen}
    />
  );
}

/**
 * Hook-free markup of «Доповни образ» (the tests call it in node): the title and a row of the
 * ONE small card (ProductTile, ♥ «Сподобалось» on its photo), each with «Приміряти» under it.
 * The row scrolls sideways on a phone.
 */
export function CompleteTheLookView({
  productName,
  items,
  favoriteIds,
  onLike,
  onTryOn,
  onOpen,
  titleId: givenTitleId,
}: {
  productName: string;
  items: readonly FeedCard[];
  favoriteIds: ReadonlySet<string>;
  onLike: (card: FeedCard) => void;
  onTryOn: (card: FeedCard) => void;
  onOpen: (card: FeedCard) => void;
  titleId?: string;
}) {
  const ownId = useId();
  const titleId = givenTitleId ?? ownId;
  if (items.length === 0) return null;
  return (
    <section className={styles.look} aria-labelledby={titleId}>
      <h3 id={titleId} className={styles.lookTitle}>
        {t.completeLookTitle}
      </h3>
      <ul
        className={styles.lookRow}
        aria-label={t.completeLookListLabel(productName)}
      >
        {items.map((card) => (
          <li key={card.id} className={styles.lookItem}>
            <ProductTile
              card={card}
              heart={{
                pressed: favoriteIds.has(card.id),
                label: t.completeLookLike(card.name),
                onToggle: () => onLike(card),
              }}
              onOpen={() => onOpen(card)}
            />
            <button
              type="button"
              className={styles.lookTryOn}
              aria-label={t.completeLookTryOnLabel(card.name)}
              data-look-try-on={card.id}
              onClick={() => onTryOn(card)}
            >
              {t.completeLookTryOn}
            </button>
          </li>
        ))}
      </ul>
    </section>
  );
}
