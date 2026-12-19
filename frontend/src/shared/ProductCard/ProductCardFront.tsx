import type { ReactNode } from "react";
import type { FeedCard } from "../../api/types";
import { productCardTexts as t, savedProductsTexts } from "../messages";
import { modelColorsOf } from "../modelColors";
import { SalePrice } from "../SalePrice/SalePrice";
import { StoreBadge } from "../StoreBadge";
import { AwardChip } from "../RewardBadge/AwardChip";
import { useBrandAwards } from "../rewards";
import { TryOnButton } from "../plus/TryOn";
import { FlipButton } from "./FlipButton";
import {
  AvailabilityLine,
  BrandName,
  nameLength,
  CardPhoto,
  CollectionLine,
  ColorList,
  type CardCornerAction,
  type CardHeart,
} from "./parts";
import { RatingBadge } from "../reviews/RatingBadge";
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
  /** A button in the same corner instead of ♥ (tiles only; «Вподобане»: «✕»). */
  cornerAction?: CardCornerAction;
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
  /** «Вподобане»: the price at the like; a higher one is shown struck through (SalePrice). */
  priceWasUah?: number;
  /** The open card: a click on another colour of the model shows its card (ProductCard). */
  onSelectColor?: (productId: string) => void;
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
  cornerAction,
  onFlip,
  onOpen,
  photoStub,
  photoBlurred,
  photoOverlay,
  titleId,
  storeBadge,
  onPhotoError,
  onSelectColor,
  priceWasUah,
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
        cornerAction={cornerAction}
        onPhotoError={onPhotoError}
      />

      {/* Plain calls, not components: the front's whole tree stays one element tree. */}
      {layout === "full"
        ? openCardInfo({ card, titleId, storeBadge, onFlip, onSelectColor })
        : tileInfo({ card, titleId, storeBadge, priceWasUah })}
    </>
  );
}

type InfoProps = Pick<
  ProductCardFrontProps,
  "card" | "titleId" | "storeBadge" | "onFlip" | "onSelectColor" | "priceWasUah"
>;

/**
 * The white info panel of the open card (layout `full`): the brand (and its collection, store
 * badge) in small capitals above the name; the name across the whole panel, its size by its
 * length (data-name-length), at most 3 lines, the whole name in `title`; the colours; a thin
 * line; «РОЗМІРИ» with the size circles and the availability line; the price pressed down
 * above «Приміряти» (FULLA+) and «ПЕРЕВЕРНУТИ».
 */
function openCardInfo({
  card,
  titleId,
  storeBadge,
  onFlip,
  onSelectColor,
}: InfoProps) {
  const hasSizes = (card.sizes ?? []).length > 0;
  // Colour switching: the model's colours as buttons; the shown colour may be sold out.
  const modelColors = modelColorsOf(card);
  const colorSwitch =
    onSelectColor !== undefined && modelColors.length > 1
      ? { colors: modelColors, activeId: card.id, onSelect: onSelectColor }
      : undefined;
  const soldOut =
    modelColors.find((color) => color.productId === card.id)?.available ===
    false;
  return (
    <div className={styles.info}>
      <div className={styles.brandTop}>
        {/* A link to the brand's site in a new tab (plain text without a product URL). */}
        <BrandName card={card} />
        <CollectionLine name={card.collectionName} />
        <StoreBadge label={storeBadge} />
        <CardAward brandName={card.brandName} />
      </div>
      <h2
        id={titleId}
        className={styles.name}
        title={card.name}
        data-name-length={nameLength(card.name)}
      >
        {card.name}
      </h2>
      {/* «★ 4.6 · 12», small, only with reviews. */}
      <RatingBadge card={card} />
      <ColorList colors={card.colors} model={colorSwitch} />
      <div className={styles.divider} aria-hidden="true" />
      {hasSizes && (
        <div className={styles.sizesBlock}>
          <p className={styles.sizesLabel} aria-hidden="true">
            {t.sizes}
          </p>
          <SizeRow sizes={card.sizes} variant="card" />
          <AvailabilityLine sizes={card.sizes} soldOut={soldOut} />
        </div>
      )}
      {!hasSizes && soldOut && <AvailabilityLine sizes={[]} soldOut />}
      {/* The price; on sale: red, the old one struck through, «Акція до …» under them. */}
      <SalePrice card={card} className={styles.price} />
      {/* FULLA+ (ADR-0030): «Приміряти», or the way to /plus; nothing when it can't be used. */}
      <TryOnButton card={card} />
      {onFlip !== undefined && <FlipButton side="front" onFlip={onFlip} />}
    </div>
  );
}

/**
 * A tile's info, one column: the name centred; the colour on the left; the brand (and
 * collection, store badge); the sizes on the right with the availability line; then, pressed
 * to the bottom so every tile of a row lines up, a thin line and the price. The colour and
 * collection rows keep their place when empty.
 */
function tileInfo({ card, titleId, storeBadge, priceWasUah }: InfoProps) {
  return (
    <div className={styles.info}>
      <h2 id={titleId} className={styles.name} title={card.name}>
        {card.name}
      </h2>
      <ColorList colors={card.colors} />
      {/* Tiles in a grid: the colour row keeps its place without colours, so tiles match. */}
      {(card.colors ?? []).length === 0 && (
        <div className={styles.reserveColorRow} aria-hidden="true" />
      )}
      <div className={styles.tileBrand}>
        {/* A link to the brand's site in a new tab (plain text without a product URL). */}
        <BrandName card={card} />
        <CollectionLine name={card.collectionName} />
        {(card.collectionName ?? "") === "" && (
          <div className={styles.reserveCollectionRow} aria-hidden="true" />
        )}
        <StoreBadge label={storeBadge} />
        <CardAward brandName={card.brandName} />
      </div>
      <SizeRow sizes={card.sizes} variant="tile" />
      <AvailabilityLine sizes={card.sizes} />
      {/* The line and the price at the bottom: on one level across the row. */}
      <div className={styles.tileFoot}>
        {/* «Вподобане»: a product that got cheaper since the like shows both prices. */}
        <SalePrice card={card} className={styles.price} wasUah={priceWasUah} />
      </div>
    </div>
  );
}

/**
 * ADR-0037: the brand's heaviest award, small, under the brand (never more than one on a
 * card); nothing for a brand without awards. The same on every card, open or tile.
 */
function CardAward({ brandName }: { brandName: string }) {
  const [top] = useBrandAwards(brandName);
  if (top === undefined) return null;
  return (
    <div className={styles.award}>
      <AwardChip kind={top} size="sm" />
    </div>
  );
}
