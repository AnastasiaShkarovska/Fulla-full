import type { FeedCard } from "../../api/types";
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
import { FlipButton } from "./FlipButton";
import styles from "./ProductCard.module.css";
import { SizeRow } from "./SizeRow";
import {
  CartAddButton,
  CartChoiceProvider,
  CartSizeChoice,
  CartStatus,
} from "../cart/AddToCart";
import type { CardLayout } from "./ProductCardFront";

export interface ProductCardBackProps {
  card: FeedCard;
  layout: CardLayout;
  heart?: CardHeart;
  /**
   * «НАЗАД» (the open card, layout `full`), where «ПЕРЕВЕРНУТИ» is on the front: shows the
   * front again. Omitted on tiles: no button (a click on the card flips it back).
   */
  onFlipBack?: () => void;
}

/**
 * The back of the ONE product card (NFR-17), the same on every page: the name with its colours,
 * brand (and collection), price, the sizes in the same style as the front (sold-out ones grey
 * and struck through, one availability line under them), material, description. At the bottom
 * one row: «НАЗАД» (open card) or ♥ (tiles), and in the centre «Додати в кошик» (ADR-0029) with
 * the size chosen in «РОЗМІРИ»; while checkout is off, or for a card that can't be bought on
 * FULLA, «Перейти на сайт бренду» in its place. A field without data is left out. Hook-free: the
 * cart's state lives in CartChoiceProvider.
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
    <CartChoiceProvider productId={card.id}>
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
            {/* ADR-0029: the size «Додати в кошик» adds (checkout on, card buyable). */}
            <CartSizeChoice
              wrap={(chips) => <div className={styles.cartSizes}>{chips}</div>}
            />
          </section>
        )}
        {!hasSizes && (
          <CartSizeChoice
            wrap={(chips) => (
              <section className={styles.section}>
                <h3 className={styles.sectionTitle}>{t.sizes}</h3>
                {chips}
              </section>
            )}
          />
        )}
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

      {/* «НАЗАД» (or ♥) and, in the centre, «Додати в кошик» / «Перейти на сайт бренду». */}
      <div className={styles.backBar}>
        {onFlipBack !== undefined && (
          <FlipButton side="back" onFlip={onFlipBack} />
        )}
        {heart !== undefined && <HeartButton heart={heart} placement="row" />}
        <div className={styles.backMain}>
          <CartAddButton fallback={<BrandSiteLink card={card} />} />
        </div>
        <CartStatus className={styles.backStatus} />
      </div>
    </CartChoiceProvider>
  );
}
