import { useLayoutEffect, useRef, useState } from "react";
import type { FeedCard } from "../../api/types";
import { productCardTexts as t } from "../messages";
import { SalePrice } from "../SalePrice/SalePrice";
import { lowStockGroups } from "../sizes";
import {
  AvailabilityLine,
  BrandName,
  nameRowStyle,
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
import { CardReviews } from "../reviews/CardReviews";
import { AskBrandButton } from "../questions/AskBrand";
import { CardQa } from "../questions/CardQa";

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
 * The back of the ONE product card (NFR-17), the same on every page. «ДЕТАЛІ ТОВАРУ», then two
 * columns (one under the other on a narrow card): on the left the name with the brand (and
 * collection) under its end, the colours and «ОБЕРІТЬ РОЗМІР» with square size buttons (the
 * chosen one black; sold-out ones grey and struck through); on the right «МАТЕРІАЛ» and «ОПИС».
 * At the bottom the price, and one row: «Додати в кошик» (ADR-0029) with the chosen size, and
 * «НАЗАД» (open card) or ♥ (tiles). While checkout is off, or for a card that can't be bought on
 * FULLA, «Перейти на сайт бренду» takes the cart button's place and the sizes are shown as
 * plain squares. A field without data is left out. Hook-free: the cart's state lives in
 * CartChoiceProvider.
 */
export function ProductCardBack({
  card,
  layout,
  heart,
  onFlipBack,
}: ProductCardBackProps) {
  const lowStock = lowStockGroups(card.sizes ?? []);
  const hasSizes = (card.sizes ?? []).length > 0;
  const hasText = Boolean(card.material) || Boolean(card.description);
  const hasDetails = hasText || hasSizes || (card.colors ?? []).length > 0;
  // Without the cart's size buttons the sizes are only to look at: «РОЗМІРИ», not «ОБЕРІТЬ».
  const plainSizes = hasSizes ? (
    <section className={styles.sizesChoice}>
      <h3 className={styles.sectionTitle}>{t.sizes}</h3>
      <SizeRow sizes={card.sizes} variant="back" />
      <AvailabilityLine sizes={card.sizes} />
    </section>
  ) : null;

  return (
    <CartChoiceProvider productId={card.id}>
      <div className={styles.backScroll}>
        <p className={styles.backKicker}>{t.detailsTitle}</p>
        {/* ProductCard.module.css .backColumns: on a wide card two columns — the name and the
            details on the left; the brand in the top right corner, «Матеріал» / «Опис» under
            it. On a narrow one the columns dissolve into one grid: the name and the brand in
            one row, then the details, then «Матеріал» / «Опис». */}
        <div
          className={styles.backColumns}
          data-layout={layout}
          data-has-text={hasText}
          style={nameRowStyle(card.name)}
        >
          <div className={styles.backMainCol}>
            <h2 className={styles.backName}>{card.name}</h2>
            <div className={styles.backLeft}>
              <div className={styles.backColors}>
                <ColorList colors={card.colors} />
              </div>
              {/* ADR-0029: the size «Додати в кошик» adds (checkout on, card buyable). */}
              <CartSizeChoice
                wrap={(chips) => (
                  <section className={styles.sizesChoice}>
                    <h3 className={styles.sectionTitle}>{t.chooseSize}</h3>
                    {chips}
                    <AvailabilityLine sizes={card.sizes} />
                  </section>
                )}
                fallback={plainSizes}
              />
              {/* «Залишилось мало: XS, S — по 1 шт.» (lowStockGroups). */}
              {lowStock.length > 0 && (
                <p className={styles.lowStock}>{t.lowStockSummary(lowStock)}</p>
              )}
            </div>
          </div>
          <div className={styles.backSideCol}>
            <div className={styles.backBrand}>
              <BrandName card={card} />
              <CollectionLine name={card.collectionName} />
            </div>
            {hasText && (
              <div className={styles.backRight}>
                {card.material && (
                  <section className={styles.section}>
                    <h3 className={styles.sectionTitle}>{t.material}</h3>
                    <p className={styles.sectionText}>{card.material}</p>
                  </section>
                )}
                {card.description && (
                  <section className={styles.section}>
                    <h3 className={styles.sectionTitle}>{t.description}</h3>
                    <Description
                      key={card.description}
                      text={card.description}
                    />
                  </section>
                )}
              </div>
            )}
          </div>
        </div>
        {!hasDetails && <p className={styles.noDetails}>{t.noDetails}</p>}
        {/* «Відгуки · N» after the description, on the open card only (tiles stay small). */}
        {layout === "full" && <CardReviews card={card} />}
        {/* «Питання і відповіді · N» (ADR-0035): what the brand showed to everyone. */}
        {layout === "full" && <CardQa productId={card.id} />}
      </div>

      <SalePrice
        card={card}
        className={`${styles.price} ${styles.backPrice}`}
      />
      {/* «Додати в кошик» / «Перейти на сайт бренду» (wide), then «НАЗАД» (or ♥). */}
      <div className={styles.backBar}>
        <div className={styles.backMain}>
          <CartAddButton fallback={<BrandSiteLink card={card} />} />
        </div>
        {onFlipBack !== undefined && (
          <FlipButton side="back" onFlip={onFlipBack} />
        )}
        {heart !== undefined && <HeartButton heart={heart} placement="row" />}
      </div>
      {/* «Запитати бренд» (ADR-0035) under «Додати в кошик», on the open card only. */}
      {layout === "full" && <AskBrandButton card={card} />}
      <CartStatus className={styles.backStatus} />
    </CartChoiceProvider>
  );
}

/**
 * The description: at its usual size while it fits; only when it would need scrolling (inside
 * its box or the back's scroll area) is it set smaller and tighter (data-length="long"), so it can be read in one view.
 */
function Description({ text }: { text: string }) {
  const ref = useRef<HTMLParagraphElement>(null);
  const [long, setLong] = useState(false);
  // The observer reports the first size at once, then every change (a new window size).
  useLayoutEffect(() => {
    const element = ref.current;
    if (element === null) return;
    // Too long when the text overflows its own box or the back's scroll area (the card's
    // height ends before the text does).
    const area = element.closest(`.${styles.backScroll}`);
    const overflows = (box: Element) => box.scrollHeight > box.clientHeight + 1;
    const observer = new ResizeObserver(() => {
      if (overflows(element) || (area !== null && overflows(area))) {
        setLong(true);
      }
    });
    observer.observe(element);
    if (area !== null) observer.observe(area);
    return () => observer.disconnect();
  }, []);
  return (
    <p
      ref={ref}
      className={`${styles.sectionText} ${styles.description}`}
      data-length={long ? "long" : "short"}
    >
      {text}
    </p>
  );
}
