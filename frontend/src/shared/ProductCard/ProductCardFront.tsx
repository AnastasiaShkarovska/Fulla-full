import type { ReactNode } from "react";
import { Link } from "react-router";
import type { FeedCard } from "../../api/types";
import { RotateIcon } from "../icons";
import { productCardTexts as t, savedProductsTexts } from "../messages.uk";
import { formatPrice } from "../price";
import { StoreBadge } from "../StoreBadge";
import {
  AvailabilityLine,
  BrandSiteLink,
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
  /** ♥ in the photo's corner; the page decides what it does. */
  heart?: CardHeart;
  /** «Перевернути»: shows the back. */
  onFlip: () => void;
  /**
   * A click on the card (not on its buttons and links) opens the full card: a transparent
   * button «Відкрити картку: …» under them. Omitted where a tap flips (the feed) or nothing
   * should happen (the modal itself, «Вподобане» while it asks to remove).
   */
  onOpen?: () => void;
  /** The brand name links to the brand's clothes (/?brand=<key>) where the page gives one. */
  brandLink?: { href: string; label: string };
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
}

/**
 * The front of the ONE product card (NFR-17), the same fields on every page: photo with ♥,
 * name with its colours, brand (and collection), store badge, price, the sizes (sold-out ones
 * grey and struck through) with one line of availability under them, «Перевернути» and
 * «Перейти на сайт бренду». A field without data is left out. The brand logo is never shown.
 */
export function ProductCardFront({
  card,
  layout,
  heart,
  onFlip,
  onOpen,
  brandLink,
  photoStub,
  photoBlurred,
  photoOverlay,
  titleId,
  storeBadge,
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
      />

      <div className={styles.info}>
        <h2 id={titleId} className={styles.name} title={card.name}>
          {card.name}
        </h2>
        <ColorList colors={card.colors} />
        {brandLink === undefined ? (
          <p className={styles.brand} title={card.brandName}>
            {card.brandName}
          </p>
        ) : (
          <Link
            to={brandLink.href}
            className={`${styles.brand} ${styles.brandLink}`}
            aria-label={brandLink.label}
            title={card.brandName}
            // Same route (/), so the browser would keep the scroll: start at the top.
            onClick={(event) => {
              event.stopPropagation();
              window.scrollTo({ top: 0 });
            }}
          >
            {card.brandName}
          </Link>
        )}
        <CollectionLine name={card.collectionName} />
        <StoreBadge label={storeBadge} />
        <p className={styles.price}>{formatPrice(card.priceUah)}</p>
        <SizeRow
          sizes={card.sizes}
          variant={layout === "tile" ? "tile" : "card"}
        />
        <AvailabilityLine sizes={card.sizes} />

        <div className={styles.actions}>
          <button
            type="button"
            className={styles.flipButton}
            aria-label={t.flipLabel}
            onClick={(event) => {
              event.stopPropagation();
              onFlip();
            }}
          >
            <RotateIcon className={styles.flipIcon} />
            {t.flip}
          </button>
          <BrandSiteLink card={card} />
        </div>
      </div>
    </>
  );
}
