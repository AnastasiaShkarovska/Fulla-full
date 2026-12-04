import type { ReactNode } from "react";
import type { FeedCard } from "../../api/types";
import { savedProductsTexts } from "../messages.uk";
import { formatPrice } from "../price";
import { StoreBadge } from "../StoreBadge";
import { FlipButton } from "./FlipButton";
import {
  AvailabilityLine,
  BrandName,
  CardPhoto,
  CollectionLine,
  ColorList,
  type CardHeart,
} from "./parts";
import styles from "./ProductCard.module.css";
import { SizeRow } from "./SizeRow";

/**
 * How big the card is and how it is laid out — never which fields it shows.
 * full: fills its parent (the swipe feed, the product modal); wide parents put the info in a
 * column beside the photo. tile: a grid or list tile (catalogue, brand page, search,
 * «Вподобане»): the front sets the height (photo 3:4 + info), the back lies over it.
 */
export type CardLayout = "full" | "tile";

export interface ProductCardFrontProps {
  card: FeedCard;
  layout: CardLayout;
  /** ♥ in the photo's corner (tiles only); the page decides what it does. */
  heart?: CardHeart;
  /**
   * «ПЕРЕВЕРНУТИ» at the bottom of the info (the open card, layout `full`): shows the back.
   * Omitted on tiles: no button.
   */
  onFlip?: () => void;
  /**
   * A click on the card (not on its buttons and links) opens the full card: a transparent
   * button «Відкрити картку: …» under them. Omitted where a tap flips (the feed) or nothing
   * should happen (the modal itself, «Вподобане» while it asks to remove).
   */
  onOpen?: () => void;
  /** Text of a plain grey stub shown instead of the photo (demo data only). */
  photoStub?: string;
  /** Blurs the photo smoothly («Вподобане» while it asks to remove). */
  photoBlurred?: boolean;
  /** Over the centre of the photo, outside its blur. */
  photoOverlay?: ReactNode;
  /** `id` of the product name, for a dialog labelled by it. */
  titleId?: string;
  /** «Магазин у Львові» under the brand (catalog.ts storeBadge); null = none. */
  storeBadge?: string | null;
  /** The photo did not load: the catalogue and the swipe feed hide the card. */
  onPhotoError?: () => void;
}

/**
 * The front of the ONE product card (NFR-17), the same fields on every page: photo (with ♥ on
 * a tile), name with its colours, brand (and collection), store badge, price, the sizes
 * (sold-out ones grey and struck through) with one line of availability under them; on the
 * open card «ПЕРЕВЕРНУТИ» at the bottom of the info. «Перейти на сайт бренду» is only on the back. A
 * field without data is left out. The brand logo is never shown.
 */
export function ProductCardFront({
  card,
  layout,
  heart,
  onFlip,
  onOpen,
  photoStub,
  photoBlurred,
  photoOverlay,
  titleId,
  storeBadge,
  onPhotoError,
}: ProductCardFrontProps) {
  return (
    <>
      {onOpen !== undefined && (
        <button
          type="button"
          className={styles.open}
          aria-label={savedProductsTexts.openCardLabel(card.name)}
          data-open-product={card.id}
          onClick={onOpen}
        />
      )}
      <CardPhoto
        card={card}
        photoStub={photoStub}
        photoBlurred={photoBlurred}
        overlay={photoOverlay}
        heart={heart}
        onPhotoError={onPhotoError}
      />

      <div className={styles.info}>
        <h2 id={titleId} className={styles.name} title={card.name}>
          {card.name}
        </h2>
        <ColorList colors={card.colors} />
        {/* Tiles in a grid: the colour row keeps its place without colours, so tiles match. */}
        {layout === "tile" && (card.colors ?? []).length === 0 && (
          <div className={styles.reserveColorRow} aria-hidden="true" />
        )}
        {/* A link to the brand's site in a new tab (plain text without a product URL). */}
        <BrandName card={card} />
        <CollectionLine name={card.collectionName} />
        {layout === "tile" && (card.collectionName ?? "") === "" && (
          <div className={styles.reserveCollectionRow} aria-hidden="true" />
        )}
        <StoreBadge label={storeBadge} />
        <p className={styles.price}>{formatPrice(card.priceUah)}</p>
        {/* In a tile the sizes are pressed to the bottom (CSS), so the bottom edges line up. */}
        <SizeRow
          sizes={card.sizes}
          variant={layout === "tile" ? "tile" : "card"}
        />
        <AvailabilityLine sizes={card.sizes} />
        {onFlip !== undefined && <FlipButton side="front" onFlip={onFlip} />}
      </div>
    </>
  );
}
