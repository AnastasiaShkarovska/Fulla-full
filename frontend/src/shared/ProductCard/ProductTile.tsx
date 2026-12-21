import type { Ref } from "react";
import type { FeedCard } from "../../api/types";
import {
  ProductCard,
  type CardCornerAction,
  type CardHeart,
} from "./ProductCard";
import styles from "./ProductTile.module.css";

export interface ProductTileProps {
  card: FeedCard;
  /** ♥ on the photo: the catalogue likes / unlikes. */
  heart?: CardHeart;
  /**
   * Optional: a button in ♥'s corner instead of ♥ («Вподобане»: «✕» removes the product at
   * once). Omitted everywhere else, so the other grids keep their ♥.
   */
  cornerAction?: CardCornerAction;
  /** A click on the tile (not on ♥ or the brand): opens the OpenProductCard in the modal. */
  onOpen?: () => void;
  /** «Магазин у Львові» (catalog.ts storeBadge); null = none. */
  storeBadge?: string | null;
  /** The photo did not load (the catalogue leaves the tile out); omitted: «Фото недоступне». */
  onPhotoError?: () => void;
  /** The wrapper, for the entrance animation (useReveal). */
  revealRef?: Ref<HTMLDivElement>;
  /** «Вподобане»: the price at the like; a higher one is shown struck through (SalePrice). */
  priceWasUah?: number;
}

/**
 * The ONE small product card of every grid: the catalogue («Усі товари», «Новинки»), the brand
 * page, categories, search and «Вподобане». The ONE ProductCard in its tile layout — photo with
 * ♥ (or «✕» on «Вподобане»), name with colours, brand, price, sizes; a click opens the full
 * card. Pages differ only in the button in the photo's corner, never in how the tile looks.
 */
export function ProductTile({
  card,
  heart,
  cornerAction,
  onOpen,
  storeBadge,
  onPhotoError,
  revealRef,
  priceWasUah,
}: ProductTileProps) {
  return (
    <div ref={revealRef} className={styles.tile}>
      <ProductCard
        card={card}
        layout="tile"
        heart={heart}
        cornerAction={cornerAction}
        onOpen={onOpen}
        storeBadge={storeBadge}
        onPhotoError={onPhotoError}
        priceWasUah={priceWasUah}
      />
    </div>
  );
}
