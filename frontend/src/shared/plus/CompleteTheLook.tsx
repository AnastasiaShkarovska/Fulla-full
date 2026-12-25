import { useQuery } from "@tanstack/react-query";
import { useId } from "react";
import { getCompleteTheLook } from "../../api/client";
import type { FeedCard } from "../../api/types";
import { plusTexts as t } from "../messages";
import { formatPrice } from "../price";
import { ProductPhoto } from "../ProductCard/parts";
import { SalePrice } from "../SalePrice/SalePrice";
import styles from "./TryOn.module.css";

/** The query of «Доповни образ» for one product: kept for 5 minutes, the row never jumps. */
export const completeTheLookKey = (
  productId: string,
  gender: "women" | "men" | null = null,
) => ["complete-the-look", productId, gender] as const;

/** The section the buyer is in (?gender=women|men of the page): decides for a unisex thing. */
function pageSection(): "women" | "men" | null {
  const gender = new URLSearchParams(window.location.search).get("gender");
  return gender === "women" || gender === "men" ? gender : null;
}

/**
 * «Доповни образ» under the try-on picture: things that go with the one tried on
 * (GET /api/products/{id}/complete-the-look). Shown while the picture is still loading; nothing
 * at all when nothing goes with it (or the request fails).
 */
export function CompleteTheLook({
  product,
  extra = [],
  selectedId,
  onOpen,
  onPick,
}: {
  /** Things shown first, before the suggestions (the outfit of «Приміряти образ»). */
  extra?: readonly FeedCard[];
  /** The first thing of the window: the row is always what goes with IT. */
  product: FeedCard;
  /** The suggestion tried on now (framed); null while the first thing is shown. */
  selectedId: string | null;
  /** A click on a suggestion's photo: its open card over the window, which stays as it is. */
  onOpen: (card: FeedCard) => void;
  /**
   * «Приміряти» under a suggestion: the window tries it on with the same photo. Never a
   * navigation: the page under the window stays as it is.
   */
  onPick: (card: FeedCard) => void;
}) {
  const gender =
    product.gender === "WOMEN"
      ? "women"
      : product.gender === "MEN"
        ? "men"
        : pageSection();
  const query = useQuery({
    queryKey: completeTheLookKey(product.id, gender),
    queryFn: () => getCompleteTheLook(product.id, gender),
    staleTime: 5 * 60_000,
    retry: false,
  });
  const titleId = useId();
  return (
    <CompleteTheLookView
      titleId={titleId}
      productName={product.name}
      items={withExtra(product.id, extra, query.data?.items ?? [])}
      selectedId={selectedId}
      onOpen={onOpen}
      onPick={onPick}
    />
  );
}

/**
 * Hook-free markup of «Доповни образ» (the tests call it in node): the title and a row of
 * things, each only its photo and price — one button that opens the thing's card — and a small
 * «Приміряти» under it. The name is in the photo's alt and the buttons' labels. The one tried
 * on now has a frame around its photo. The row scrolls sideways.
 */
export function CompleteTheLookView({
  productName,
  items,
  selectedId = null,
  onOpen,
  onPick,
  titleId,
}: {
  productName: string;
  items: readonly FeedCard[];
  selectedId?: string | null;
  onOpen: (card: FeedCard) => void;
  onPick: (card: FeedCard) => void;
  /** The id of the title (CompleteTheLook gives useId()): the view has no hooks. */
  titleId: string;
}) {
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
          <li
            key={card.id}
            className={styles.lookItem}
            data-selected={card.id === selectedId || undefined}
          >
            <button
              type="button"
              className={styles.lookOpen}
              aria-label={t.completeLookOpenLabel(
                card.name,
                formatPrice(card.priceUah),
              )}
              data-look-open={card.id}
              onClick={(event) => {
                // Safari does not focus a clicked button; the card gives the focus back to it.
                event.currentTarget.focus({ preventScroll: true });
                onOpen(card);
              }}
            >
              <span className={styles.lookPhoto}>
                <ProductPhoto
                  key={card.photoUrl}
                  url={card.photoUrl}
                  alt={card.name}
                />
              </span>
              <SalePrice
                card={card}
                className={styles.lookPrice}
                tag="span"
                showEnd={false}
              />
            </button>
            <button
              type="button"
              className={styles.lookTryOn}
              aria-label={t.completeLookTryOnLabel(card.name)}
              aria-pressed={card.id === selectedId}
              data-look-try-on={card.id}
              onClick={() => onPick(card)}
            >
              {card.id === selectedId
                ? t.completeLookPicked
                : t.completeLookTryOn}
            </button>
          </li>
        ))}
      </ul>
    </section>
  );
}

/** `extra` first (without the window's first thing), then the suggestions not among them. */
function withExtra(
  firstId: string,
  extra: readonly FeedCard[],
  items: readonly FeedCard[],
): FeedCard[] {
  const head = extra.filter((item) => item.id !== firstId);
  const ids = new Set([firstId, ...head.map((item) => item.id)]);
  return [...head, ...items.filter((item) => !ids.has(item.id))];
}
