import { useState, type ReactNode } from "react";
import type { FeedCard } from "../../api/types";
import { formatPrice } from "../price";
import { ProductCardBack } from "./ProductCardBack";
import { ProductCardFront, type CardLayout } from "./ProductCardFront";
import type { CardHeart } from "./parts";
import styles from "./ProductCard.module.css";

export { CollectionLine } from "./parts";
export type { CardHeart } from "./parts";
export type { CardLayout } from "./ProductCardFront";

interface ProductCardProps {
  card: FeedCard;
  /** Size and layout only (ProductCardFront): never a different set of fields. */
  layout?: CardLayout;
  /** Controlled flip (the feed flips by keyboard too); omit to let the card keep its own state. */
  flipped?: boolean;
  onFlippedChange?: (flipped: boolean) => void;
  /** ♥ on both sides; the page decides what it does. */
  heart?: CardHeart;
  /** A click on the front (not on its controls) opens the full card. */
  onOpen?: () => void;
  /** The brand name as a link to the brand's clothes. */
  brandLink?: { href: string; label: string };
  /** Text of a plain grey stub shown instead of the photo (demo data only). */
  photoStub?: string;
  /** Blurs the photo smoothly («Вподобане» while it asks to remove). */
  photoBlurred?: boolean;
  /** `id` of the product name, for a dialog that is labelled by it. */
  titleId?: string;
  /** Over the centre of the photo, outside its blur. */
  photoOverlay?: ReactNode;
  /** «Магазин у Львові» under the brand (catalog.ts storeBadge); null = none. */
  storeBadge?: string | null;
}

/**
 * The ONE product card (NFR-17) of every page: the swipe feed, the catalogue, the brand page,
 * search, «Вподобане» and the full card over them. ProductCardFront and ProductCardBack show
 * the same fields everywhere; pages differ only by `layout` and by what ♥ does.
 */
export function ProductCard({
  card,
  layout = "full",
  flipped: flippedProp,
  onFlippedChange,
  heart,
  onOpen,
  brandLink,
  photoStub,
  photoBlurred,
  titleId,
  photoOverlay,
  storeBadge,
}: ProductCardProps) {
  const [ownFlipped, setOwnFlipped] = useState(false);
  const flipped = flippedProp ?? ownFlipped;
  const setFlipped = (value: boolean) => {
    if (flippedProp === undefined) setOwnFlipped(value);
    onFlippedChange?.(value);
  };

  return (
    <article
      className={styles.card}
      data-layout={layout}
      aria-label={[
        card.name,
        card.brandName,
        card.collectionName,
        formatPrice(card.priceUah),
      ]
        .filter((part) => part !== undefined && part !== "")
        .join(", ")}
    >
      <div className={styles.inner} data-flipped={flipped}>
        <div
          className={`${styles.face} ${styles.front}`}
          inert={flipped}
          aria-hidden={flipped}
        >
          <ProductCardFront
            card={card}
            layout={layout}
            heart={heart}
            onFlip={() => setFlipped(true)}
            onOpen={onOpen}
            brandLink={brandLink}
            photoStub={photoStub}
            photoBlurred={photoBlurred}
            photoOverlay={photoOverlay}
            titleId={titleId}
            storeBadge={storeBadge}
          />
        </div>
        <div
          className={`${styles.face} ${styles.back}`}
          inert={!flipped}
          aria-hidden={!flipped}
        >
          <ProductCardBack
            card={card}
            layout={layout}
            heart={heart}
            onFlipBack={() => setFlipped(false)}
          />
        </div>
      </div>
    </article>
  );
}
