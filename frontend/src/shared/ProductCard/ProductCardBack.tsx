import type { FeedCard } from "../../api/types";
import { RotateIcon } from "../icons";
import { productCardTexts as t } from "../messages.uk";
import { formatPrice } from "../price";
import { fewSizesInStock, lowStockGroups, stockHint } from "../sizes";
import {
  AvailabilityLine,
  BrandName,
  BrandSiteLink,
  CollectionLine,
  ColorList,
  HeartButton,
  type CardHeart,
} from "./parts";
import styles from "./ProductCard.module.css";
import { SizeRow } from "./SizeRow";
import { AddToCart } from "../cart/AddToCart";
import type { CardLayout } from "./ProductCardFront";

export interface ProductCardBackProps {
  card: FeedCard;
  layout: CardLayout;
  heart?: CardHeart;
  /** «Перевернути»: shows the front again. */
  onFlipBack: () => void;
}

/**
 * The back of the ONE product card (NFR-17), the same on every page: the name with its colours,
 * brand (and collection), price, the sizes in the same style as the front (sold-out ones grey
 * and struck through, one availability line under them), material, description, and the
 * buttons «Перевернути», ♥ and «Перейти на сайт бренду». A field without data is left out.
 */
export function ProductCardBack({
  card,
  layout,
  heart,
  onFlipBack,
}: ProductCardBackProps) {
  const lowStock = lowStockGroups(card.sizes ?? []);
  const hasSizes = (card.sizes ?? []).length > 0;
  // The stock is a copy from the last import: said once, when many sizes are in stock (with
  // one or two, or none, the availability line says which).
  const showStockNote =
    hasSizes &&
    stockHint(card.sizes) === null &&
    fewSizesInStock(card.sizes) === null;
  const hasDetails =
    Boolean(card.material) ||
    Boolean(card.description) ||
    hasSizes ||
    (card.colors ?? []).length > 0;

  return (
    <>
      <div className={styles.backScroll}>
        <p className={styles.backKicker}>{t.detailsTitle}</p>
        <h2 className={styles.backName}>{card.name}</h2>
        <ColorList colors={card.colors} />
        <BrandName card={card} />
        <CollectionLine name={card.collectionName} />
        <p className={`${styles.price} ${styles.backPrice}`}>
          {formatPrice(card.priceUah)}
        </p>

        {hasSizes && (
          <section className={styles.section}>
            <h3 className={styles.sectionTitle}>{t.sizes}</h3>
            <SizeRow
              sizes={card.sizes}
              variant={layout === "tile" ? "tile" : "card"}
            />
            <AvailabilityLine sizes={card.sizes} />
            {/* «Залишилось мало: XS, S — по 1 шт.» (lowStockGroups). */}
            {lowStock.length > 0 && (
              <p className={styles.lowStock}>{t.lowStockSummary(lowStock)}</p>
            )}
            {showStockNote && (
              <p className={styles.stockNote}>{t.stockMayChange}</p>
            )}
          </section>
        )}
        {/* ADR-0029: «В кошик» with the size, only while checkout is on and the card can be bought. */}
        <AddToCart productId={card.id} />
        {card.material && (
          <section className={styles.section}>
            <h3 className={styles.sectionTitle}>{t.material}</h3>
            <p className={styles.sectionText}>{card.material}</p>
          </section>
        )}
        {card.description && (
          <section className={styles.section}>
            <h3 className={styles.sectionTitle}>{t.description}</h3>
            <p className={`${styles.sectionText} ${styles.description}`}>
              {card.description}
            </p>
          </section>
        )}
        {!hasDetails && <p className={styles.noDetails}>{t.noDetails}</p>}
      </div>

      <div className={styles.actions}>
        <button
          type="button"
          className={styles.flipButton}
          aria-label={t.backLabel}
          onClick={(event) => {
            event.stopPropagation();
            onFlipBack();
          }}
        >
          <RotateIcon className={styles.flipIcon} />
          {t.flip}
        </button>
        {heart !== undefined && <HeartButton heart={heart} placement="row" />}
        <BrandSiteLink card={card} />
      </div>
    </>
  );
}
