import { StoreBadge } from "../StoreBadge";
import { useState, type CSSProperties, type ReactNode } from "react";
import { motion, useReducedMotion } from "motion/react";
import type { FeedCard, ProductColor } from "../../api/types";
import { RotateIcon } from "../icons";
import { productCardTexts as t } from "../messages.uk";
import { formatPrice } from "../price";
import {
  fewSizesInStock,
  lowStockGroups,
  lowStockQuantity,
  uniqueSizes,
  type FewSizes,
} from "../sizes";
import styles from "./ProductCard.module.css";
import { SizeRow } from "./SizeRow";

/** Only a plain `#rrggbb` from the data becomes a swatch colour. */
const HEX_COLOR = /^#[0-9a-f]{6}$/i;

/** How strongly `photoBlurred` blurs the photo. */
const PHOTO_BLUR = "blur(10px)";
const PHOTO_SHARP = "blur(0px)";

interface ProductCardProps {
  card: FeedCard;
  /** Controlled flip (the feed flips by keyboard too); omit to let the card keep its own state. */
  flipped?: boolean;
  onFlippedChange?: (flipped: boolean) => void;
  /** Text of a plain grey stub shown instead of the photo (demo data only). */
  photoStub?: string;
  /**
   * false: the compact card of the «Вподобане» list — only the front, no «Перевернути» and no
   * back side. Default true (the feed, the full card over «Вподобане»).
   */
  flippable?: boolean;
  /** Blurs the photo smoothly (the «Вподобане» list while removing asks to confirm). */
  photoBlurred?: boolean;
  /** `id` of the product name, for a dialog that is labelled by it. */
  titleId?: string;
  /**
   * Shown over the centre of the photo, outside its blur («Вподобане» puts the «Видалити?»
   * question here). Omitted in the feed, which keeps the plain photo box.
   */
  photoOverlay?: ReactNode;
  /** «Магазин у Львові» under the brand (the buyer's city, catalog.ts storeBadge); null = none. */
  storeBadge?: string | null;
  /**
   * The product modal: a small «Наявність на сайті бренду може змінитися» next to the sizes
   * (front and back), since the stock is a copy from the last import.
   */
  stockNote?: boolean;
}

/**
 * ADR-0020: under the brand of a marketplace («ВСІ. СВОЇ»), smaller, its collection
 * («SIL'»). Nothing for every other card and for saved data without it.
 */
export function CollectionLine({ name }: { name: string | undefined }) {
  if (name === undefined || name === "") return null;
  return (
    <p className={styles.collection} title={name}>
      {name}
    </p>
  );
}

/**
 * The ONE product card renderer (NFR-17): the swipe feed, «Вподобане» and the brand preview.
 * Front: photo + name, brand, price (US-08.2) and one line of the sizes in stock when the
 * data has sizes (the photo stays clear). Back: every detail (sizes, colour, material, description) that the data has. The brand logo is never shown (US-08.2 CL). The card fills its parent;
 * the parent decides the size, the card switches to the side column when it is wide enough.
 */
export function ProductCard({
  card,
  flipped: flippedProp,
  onFlippedChange,
  photoStub,
  flippable = true,
  photoBlurred,
  titleId,
  photoOverlay,
  storeBadge,
  stockNote = false,
}: ProductCardProps) {
  const [ownFlipped, setOwnFlipped] = useState(false);
  const reduceMotion = useReducedMotion() ?? false;
  const flipped = flippable && (flippedProp ?? ownFlipped);
  const setFlipped = (value: boolean) => {
    if (flippedProp === undefined) setOwnFlipped(value);
    onFlippedChange?.(value);
  };

  // The back lists every size once, in the filter's order, by the same rules as the front
  // (uniqueSizes: a size written twice never shows two counts); the front shows what fits.
  const sizes = uniqueSizes(card.sizes ?? []);
  const lowStock = lowStockGroups(card.sizes ?? []);
  const few = fewSizesInStock(card.sizes);
  const colors = card.colors ?? [];
  const hasDetails =
    Boolean(card.material) ||
    Boolean(card.description) ||
    sizes.length > 0 ||
    colors.length > 0;

  const photoBox = (
    <motion.div
      className={styles.photoBox}
      // Only a card that is asked to blur gets a filter: the feed keeps a plain box.
      initial={false}
      animate={
        photoBlurred === undefined
          ? undefined
          : { filter: photoBlurred ? PHOTO_BLUR : PHOTO_SHARP }
      }
      transition={{ duration: reduceMotion ? 0 : 0.25, ease: "easeOut" }}
    >
      {photoStub !== undefined ? (
        <div className={styles.photoStub} role="img" aria-label={photoStub}>
          <span aria-hidden="true">{photoStub}</span>
        </div>
      ) : (
        <ProductPhoto key={card.photoUrl} url={card.photoUrl} alt={card.name} />
      )}
    </motion.div>
  );

  return (
    <article
      className={styles.card}
      aria-label={[
        card.name,
        card.brandName,
        card.collectionName,
        formatPrice(card.priceUah),
      ]
        .filter((part) => part !== undefined && part !== "")
        .join(", ")}
    >
      <div className={styles.inner} data-flipped={flipped}>
        <div
          className={`${styles.face} ${styles.front}`}
          inert={flipped}
          aria-hidden={flipped}
        >
          {photoOverlay === undefined ? (
            photoBox
          ) : (
            <div className={styles.photoArea}>
              {photoBox}
              <div className={styles.photoOverlay}>{photoOverlay}</div>
            </div>
          )}

          <div className={styles.info}>
            <h2 id={titleId} className={styles.name} title={card.name}>
              {card.name}
            </h2>
            <p className={styles.brand} title={card.brandName}>
              {card.brandName}
            </p>
            <CollectionLine name={card.collectionName} />
            <StoreBadge label={storeBadge} />
            <p className={styles.price}>{formatPrice(card.priceUah)}</p>

            {/* Only the sizes in one line; colours, material and description are on the back. */}
            <SizeRow sizes={card.sizes} variant="card" />
            {/* One or two sizes left: which ones, small, in the accent colour (fewSizesInStock).
                The general «Наявність … може змінитися» is only on the back, with many sizes. */}
            {few !== null && <FewSizesNote few={few} />}

            {flippable && (
              <button
                type="button"
                className={styles.flipButton}
                aria-label={t.flipLabel}
                onClick={() => setFlipped(true)}
              >
                <RotateIcon className={styles.flipIcon} />
                {t.flip}
              </button>
            )}
          </div>
        </div>

        {flippable && (
          <div
            className={`${styles.face} ${styles.back}`}
            inert={!flipped}
            aria-hidden={!flipped}
          >
            <div className={styles.backScroll}>
              <p className={styles.backKicker}>{t.detailsTitle}</p>
              <h2 className={styles.backName}>{card.name}</h2>
              <p className={styles.brand}>{card.brandName}</p>
              <CollectionLine name={card.collectionName} />

              {sizes.length > 0 && (
                <section className={styles.section}>
                  <h3 className={styles.sectionTitle}>{t.sizes}</h3>
                  <ul
                    className={styles.backSizes}
                    aria-label={t.sizes}
                    data-badges={sizes.some(
                      (size) => lowStockQuantity(size) !== null,
                    )}
                  >
                    {sizes.map((size) => {
                      const count = lowStockQuantity(size);
                      return (
                        <li
                          key={size.label}
                          className={styles.backSize}
                          data-available={size.available}
                        >
                          <span className={styles.backSizePill}>
                            {size.label}
                            {count !== null && (
                              <span
                                className={styles.backSizeBadge}
                                aria-hidden="true"
                              >
                                {count}
                              </span>
                            )}
                          </span>
                          {!size.available && (
                            <span className={styles.backSizeNote}>
                              {t.outOfStock}
                            </span>
                          )}
                        </li>
                      );
                    })}
                  </ul>
                  {/* «Залишилось мало: XS, S — по 1 шт.» (lowStockGroups). */}
                  {lowStock.length > 0 && (
                    <p className={styles.lowStock}>
                      {t.lowStockSummary(lowStock)}
                    </p>
                  )}
                  {few !== null ? (
                    <FewSizesNote few={few} />
                  ) : (
                    stockNote && (
                      <p className={styles.stockNote}>{t.stockMayChange}</p>
                    )
                  )}
                </section>
              )}
              {colors.length > 0 && (
                <section className={styles.section}>
                  <h3 className={styles.sectionTitle}>{t.colors}</h3>
                  <ul className={styles.colors}>
                    {colors.map((color) => (
                      <ColorSwatch key={color.name} color={color} />
                    ))}
                  </ul>
                </section>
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
              <section className={styles.section}>
                <h3 className={styles.sectionTitle}>{t.price}</h3>
                <p className={`${styles.sectionText} ${styles.backPrice}`}>
                  {formatPrice(card.priceUah)}
                </p>
              </section>
              {!hasDetails && <p className={styles.noDetails}>{t.noDetails}</p>}
            </div>

            <button
              type="button"
              className={styles.flipButton}
              aria-label={t.backLabel}
              onClick={() => setFlipped(false)}
            >
              <RotateIcon className={styles.flipIcon} />
              {t.back}
            </button>
          </div>
        )}
      </div>
    </article>
  );
}

/** Photo with a placeholder on error; the text and the buttons keep working (US-08.2 S2, NFR-10). */
function ProductPhoto({ url, alt }: { url: string; alt: string }) {
  const [failed, setFailed] = useState(url.trim() === "");
  if (failed) {
    return (
      <div
        className={styles.photoPlaceholder}
        role="img"
        aria-label={t.photoPlaceholder}
      >
        <span aria-hidden="true">FULLA</span>
        <span className={styles.photoPlaceholderText}>
          {t.photoPlaceholder}
        </span>
      </div>
    );
  }
  return (
    <img
      className={styles.photo}
      src={url}
      alt={alt}
      draggable={false}
      referrerPolicy="no-referrer"
      onError={() => setFailed(true)}
    />
  );
}

function ColorSwatch({ color }: { color: ProductColor }) {
  // `hex` is null for a colour name the importer doesn't know (api.md §2.2).
  const hex =
    color.hex !== null && HEX_COLOR.test(color.hex) ? color.hex : null;
  return (
    <li
      className={styles.color}
      data-unknown={hex === null}
      // The product's own colour comes from the data, not from the palette tokens.
      style={hex !== null ? ({ "--swatch": hex } as CSSProperties) : undefined}
      title={color.name}
    >
      <span className={styles.colorSwatch} aria-hidden="true" />
      {color.name}
    </li>
  );
}

/** «Залишився лише розмір M» / «Лише 2 розміри в наявності»: from availability only, never a count. */
function FewSizesNote({ few }: { few: FewSizes }) {
  return (
    <p className={styles.fewSizes}>
      {few.kind === "one"
        ? t.onlySizeLeft(few.label)
        : t.fewSizesLeft(few.count)}
    </p>
  );
}
