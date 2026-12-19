import { useEffect, useState, type ReactNode } from "react";
import type { FeedCard } from "../../api/types";
import { discountTexts, productCardTexts as t } from "../messages";
import { formatPrice } from "../price";
import { saleOf } from "../sale";
import { createCardTap, type CardTap, type TapClick } from "./cardTap";
import { ProductCardBack } from "./ProductCardBack";
import { ProductCardFront, type CardLayout } from "./ProductCardFront";
import type { CardCornerAction, CardHeart } from "./parts";
import styles from "./ProductCard.module.css";

export { CollectionLine } from "./parts";
export type { CardCornerAction, CardHeart } from "./parts";
export type { CardLayout } from "./ProductCardFront";

interface ProductCardProps {
  card: FeedCard;
  /** Size and layout only (ProductCardFront): never a different set of fields. */
  layout?: CardLayout;
  /** Controlled flip (the feed flips by keyboard too); omit to let the card keep its own state. */
  flipped?: boolean;
  onFlippedChange?: (flipped: boolean) => void;
  /**
   * ♥ on both sides of a TILE; the page decides what it does. The open card (layout `full`)
   * never has one: liking is «Сподобалось» / the swipe beside it, or the ♥ of the tile.
   */
  heart?: CardHeart;
  /**
   * A TILE only: a button in the photo's corner instead of ♥ («Вподобане»: «✕» removes). With
   * it the tile shows no ♥ on either side. Omitted: ♥ as before.
   */
  cornerAction?: CardCornerAction;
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
  /** «Вподобане»: the price at the like; a higher one is shown struck through (SalePrice). */
  priceWasUah?: number;
  /**
   * A click anywhere on the card (photo, name, price, the text on the back — not its buttons and
   * links) flips it, and so do Enter and Space on it: the full card and the swipe card. Off for
   * tiles, where a click opens the full card instead.
   */
  flipOnClick?: boolean;
  /** The swipe feed: a double tap on the card puts it in the cart (a single tap still flips). */
  onDoubleTap?: () => void;
  /**
   * The photo did not load: the catalogue and the swipe feed leave the card out
   * (shared/brokenPhotos.ts). Without it the placeholder «Фото недоступне» stays (the cabinet,
   * the preview, «Вподобане»).
   */
  onPhotoError?: () => void;
  /**
   * The open card of a colour of a model (FeedCard.modelColors): a click on another colour's
   * circle asks the page to show that colour's card (the swipe feed, the product modal).
   * Omitted: the colours are plain circles.
   */
  onSelectColor?: (productId: string) => void;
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
export function flipCardProps(
  tap: CardTap,
  flip: () => void,
  onDoubleTap?: () => void,
) {
  return {
    role: "button",
    tabIndex: 0,
    "aria-label": t.flipCardLabel,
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
        { active: true, onFlip: flip, onDoubleTap },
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
 * categories, search, «Вподобане», the account and the full card over them. ProductCardFront
 * and ProductCardBack show the same fields everywhere. Two sizes only, each with its own
 * wrapper — never a page-specific variant:
 * - OpenProductCard (layout `full`): the swipe feed and the product modal. Photo left, info
 *   right, «ПЕРЕВЕРНУТИ» / «НАЗАД», no ♥; the back has the details and «Додати в кошик» (the
 *   brand-site link while checkout is off or the card can't be bought on FULLA).
 * - ProductTile (layout `tile`): every grid. ♥ on the photo; a click opens the OpenProductCard.
 */
/** «Знижка 25%» in the card's accessible name while a brand's sale is on. */
function saleLabel(card: FeedCard): string | undefined {
  const sale = saleOf(card);
  return sale === null ? undefined : discountTexts.badgeLabel(sale.percent);
}

export function ProductCard(props: ProductCardProps) {
  const { flipped: flippedProp, onFlippedChange } = props;
  const [ownFlipped, setOwnFlipped] = useState(false);
  const flipped = flippedProp ?? ownFlipped;
  const setFlipped = (value: boolean) => {
    if (flippedProp === undefined) setOwnFlipped(value);
    onFlippedChange?.(value);
  };
  // A tap is a short press that barely moved (≤ 8 px): a swipe, a drag, a scroll of the back or
  // a text selection never flips (cardTap.ts).
  const [tap] = useState(() => createCardTap({ hasSelection }));
  // A flip still waiting for a possible second tap never fires on a card that is gone.
  useEffect(() => () => tap.dispose(), [tap]);
  return (
    <ProductCardView
      {...props}
      flipped={flipped}
      setFlipped={setFlipped}
      tap={tap}
    />
  );
}

type ProductCardViewProps = Omit<
  ProductCardProps,
  "flipped" | "onFlippedChange"
> & {
  flipped: boolean;
  /** Turns the card: «ПЕРЕВЕРНУТИ» / «НАЗАД», a tap on the card, Enter / Space on it. */
  setFlipped: (flipped: boolean) => void;
  tap: CardTap;
};

/** Hook-free markup of ProductCard (the tests call it in node). */
export function ProductCardView({
  card,
  layout = "full",
  flipped,
  setFlipped,
  tap,
  heart,
  cornerAction,
  onOpen,
  photoStub,
  onPhotoError,
  photoBlurred,
  titleId,
  photoOverlay,
  storeBadge,
  priceWasUah,
  flipOnClick = false,
  onDoubleTap,
  onSelectColor,
}: ProductCardViewProps) {
  // The open card (feed, modal): «ПЕРЕВЕРНУТИ» / «НАЗАД» and no ♥, wherever it is shown.
  const isOpenCard = layout === "full";
  const flipButton = isOpenCard;
  const cardCornerAction = isOpenCard ? undefined : cornerAction;
  const cardHeart =
    isOpenCard || cardCornerAction !== undefined ? undefined : heart;
  const flipProps = flipOnClick
    ? flipCardProps(tap, () => setFlipped(!flipped), onDoubleTap)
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
        saleLabel(card),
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
            heart={cardHeart}
            cornerAction={cardCornerAction}
            onFlip={flipButton ? () => setFlipped(true) : undefined}
            onOpen={onOpen}
            photoStub={photoStub}
            photoBlurred={photoBlurred}
            photoOverlay={photoOverlay}
            titleId={titleId}
            storeBadge={storeBadge}
            priceWasUah={priceWasUah}
            onPhotoError={onPhotoError}
            onSelectColor={isOpenCard ? onSelectColor : undefined}
          />
        </div>
        <div
          className={`${styles.face} ${styles.back}`}
          data-flip-button={flipButton ? "" : undefined}
          inert={!flipped}
          aria-hidden={!flipped}
        >
          <ProductCardBack
            card={card}
            layout={layout}
            heart={cardHeart}
            onFlipBack={flipButton ? () => setFlipped(false) : undefined}
          />
        </div>
      </div>
    </article>
  );
}

type OpenProductCardProps = Omit<
  ProductCardProps,
  | "layout"
  | "heart"
  | "cornerAction"
  | "onOpen"
  | "flipOnClick"
  | "photoBlurred"
  | "photoOverlay"
> & {
  /** A tap on the card flips it; off only while the swipe card flies away. Default: on. */
  flipOnClick?: boolean;
};

/**
 * The OPEN product card, the same to the pixel wherever a product is opened: the swipe feed
 * (with «Не сьогодні» / «Сподобалось» around it) and the product modal of the catalogue, the
 * brand page, categories, search, «Вподобане» and the account (dimmed page and «×» around it).
 * Front: photo left; name, colours, brand, price, sizes, the stock hint; «ПЕРЕВЕРНУТИ» at the
 * bottom right. No ♥. Back: «ДЕТАЛІ ТОВАРУ», sizes, material, description, «НАЗАД» and «Додати в
 * кошик» (or «Перейти на сайт бренду»). Pages change only what is around it, never the card.
 */
export function OpenProductCard({
  flipOnClick = true,
  ...props
}: OpenProductCardProps) {
  return <ProductCard {...props} layout="full" flipOnClick={flipOnClick} />;
}
