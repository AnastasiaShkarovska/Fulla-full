import type { CardSale } from "../../api/types";
import { discountTexts as t } from "../messages";
import { formatPrice } from "../price";
import { saleOf } from "../sale";
import styles from "./SalePrice.module.css";

type Priced = CardSale & { priceUah: number };

/**
 * The ONE price of a product everywhere a card or a thumbnail shows it (the open card, its back,
 * the grid tile, the small thumbnails of the collections). Without a sale: the plain price in
 * the caller's style, exactly as before. With one: the new price red, the old one grey and
 * struck through beside it, and «Акція до 15 грудня» under them when the sale has an end date.
 */
export function SalePrice({
  card,
  className,
  format = formatPrice,
  showEnd = true,
  tag: Tag = "p",
  now,
}: {
  card: Priced;
  /** The price's own style (e.g. the card's `.price`). */
  className?: string;
  /** The text of an amount; «2400 грн» by default. */
  format?: (priceUah: number) => string;
  /** «Акція до …» under the price (off on the tiniest thumbnails). */
  showEnd?: boolean;
  /** "span" inside a button or a link (phrasing content only). */
  tag?: "p" | "span";
  /** For tests: the moment to judge the end of the sale by. */
  now?: number;
}) {
  const sale = saleOf(card, now);
  if (sale === null) {
    return <Tag className={className}>{format(card.priceUah)}</Tag>;
  }
  return (
    <>
      <Tag
        className={`${className ?? ""} ${styles.salePrice}`.trim()}
        data-sale=""
      >
        <span className={styles.newPrice}>
          <span className={styles.visuallyHidden}>{t.newPriceLabel}: </span>
          {format(card.priceUah)}
        </span>
        <s className={styles.oldPrice}>
          <span className={styles.visuallyHidden}>{t.oldPriceLabel}: </span>
          {format(sale.oldPriceUah)}
        </s>
      </Tag>
      {showEnd && sale.endsOn !== null && (
        <Tag className={styles.endsOn}>{t.endsOn(sale.endsOn)}</Tag>
      )}
    </>
  );
}

/** The red «−25%» in the top left corner of a photo; nothing without an active sale. */
export function SaleBadge({
  card,
  size = "normal",
  now,
}: {
  card: Priced;
  size?: "normal" | "small";
  now?: number;
}) {
  const sale = saleOf(card, now);
  if (sale === null) return null;
  return (
    <span
      className={styles.badge}
      data-size={size}
      data-sale-badge=""
      title={t.badgeLabel(sale.percent)}
    >
      {t.badge(sale.percent)}
    </span>
  );
}
