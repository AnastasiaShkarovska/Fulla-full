import { useState, type ReactNode } from "react";
import type { FeedCard } from "../../api/types";
import { productCardTexts as t } from "../messages.uk";
import { formatPrice } from "../price";
import { createCardTap, type CardTap, type TapClick } from "./cardTap";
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
  /**
   * A click anywhere on the card (photo, name, price, the text on the back — not its buttons and
   * links) flips it, and so do Enter and Space on it: the full card and the swipe card. Off for
   * tiles, where a click opens the full card instead.
   */
  flipOnClick?: boolean;
  /**
   * The photo did not load: the catalogue and the swipe feed leave the card out
   * (shared/brokenPhotos.ts). Without it the placeholder «Фото недоступне» stays (the cabinet,
   * the preview, «Вподобане»).
   */
  onPhotoError?: () => void;
}

/** The parts of a pointer / mouse event the tap reads (a React event fits). */
interface CardPointerEvent {
  clientX: number;
  clientY: number;
  timeStamp: number;
  target: unknown;
}

/** The parts of a key event the card reads (a React event fits). */
interface CardKeyEvent {
  key: string;
  target: unknown;
  currentTarget: unknown;
  preventDefault: () => void;
  stopPropagation: () => void;
}

/**
 * The attributes and handlers that make the whole card a button that flips it (hook-free, so
 * the tests call them in node). A click flips unless it lands on a control (cardTap's
 * NO_FLIP_SELECTOR: buttons, links, the sizes), moved more than 8 px (a swipe, a drag), lasted
 * long, scrolled the back or ended a text selection; Enter and Space on the card flip it too.
 */
export function flipCardProps(tap: CardTap, flip: () => void) {
  return {
    role: "button",
    tabIndex: 0,
    "aria-label": t.flipCardLabel,
    title: t.flipCardHint,
    "data-flip-card": "",
    onPointerDown: (event: CardPointerEvent) => tap.pointerDown(event),
    onPointerCancel: () => tap.pointerCancel(),
    onScrollCapture: () => tap.scroll(),
    onClick: (event: CardPointerEvent) => {
      const target = event.target as { closest?: unknown } | null;
      tap.click(
        {
          clientX: event.clientX,
          clientY: event.clientY,
          timeStamp: event.timeStamp,
          target:
            target !== null && typeof target.closest === "function"
              ? (target as TapClick["target"])
              : null,
        },
        { active: true, onFlip: flip },
      );
    },
    onKeyDown: (event: CardKeyEvent) => {
      // Only on the card itself: Enter on «Перейти на сайт бренду» opens the link.
      if (event.target !== event.currentTarget) return;
      if (event.key !== "Enter" && event.key !== " ") return;
      event.preventDefault(); // Space must not scroll the page
      event.stopPropagation(); // …nor flip it once more by the feed's own Space key
      flip();
    },
  };
}

/** Selected text on the page: the click that ends a selection never flips. */
const hasSelection = () =>
  typeof window !== "undefined" &&
  (window.getSelection()?.toString() ?? "") !== "";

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
  photoStub,
  onPhotoError,
  photoBlurred,
  titleId,
  photoOverlay,
  storeBadge,
  flipOnClick = false,
}: ProductCardProps) {
  const [ownFlipped, setOwnFlipped] = useState(false);
  const flipped = flippedProp ?? ownFlipped;
  const setFlipped = (value: boolean) => {
    if (flippedProp === undefined) setOwnFlipped(value);
    onFlippedChange?.(value);
  };
  // A tap is a short press that barely moved (≤ 8 px): a swipe, a drag, a scroll of the back or
  // a text selection never flips (cardTap.ts).
  const [tap] = useState(() => createCardTap({ hasSelection }));
  const flipProps = flipOnClick
    ? flipCardProps(tap, () => setFlipped(!flipped))
    : {};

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
      <div className={styles.inner} data-flipped={flipped} {...flipProps}>
        <div
          className={`${styles.face} ${styles.front}`}
          inert={flipped}
          aria-hidden={flipped}
        >
          <ProductCardFront
            card={card}
            layout={layout}
            heart={heart}
            onOpen={onOpen}
            photoStub={photoStub}
            photoBlurred={photoBlurred}
            photoOverlay={photoOverlay}
            titleId={titleId}
            storeBadge={storeBadge}
            onPhotoError={onPhotoError}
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
