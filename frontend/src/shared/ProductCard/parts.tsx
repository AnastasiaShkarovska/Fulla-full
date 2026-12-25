import {
  useEffect,
  useRef,
  useState,
  type CSSProperties,
  type ReactNode,
  type RefObject,
  type SyntheticEvent,
} from "react";
import { motion, useReducedMotion } from "motion/react";
import type {
  FeedCard,
  ModelColor,
  ProductColor,
  ProductSize,
} from "../../api/types";
import { isSelectableColor } from "../modelColors";
import { recordBrandClick } from "../brandClicks";
import { CloseIcon, ExternalLinkIcon, HeartIcon } from "../icons";
import { brandSiteHref, withUtm } from "../links";
import { productCardTexts as t, savedProductsTexts } from "../messages";
import { fewSizesInStock, stockHint } from "../sizes";
import { SaleBadge } from "../SalePrice/SalePrice";
import styles from "./ProductCard.module.css";

/**
 * The pieces both sides of the ONE product card are built from (ProductCardFront,
 * ProductCardBack). Each shows its field only when the product has the data for it.
 */

/** Only a plain `#rrggbb` from the data becomes a swatch colour. */
const HEX_COLOR = /^#[0-9a-f]{6}$/i;

/** How strongly `photoBlurred` blurs the photo. */
const PHOTO_BLUR = "blur(10px)";
const PHOTO_SHARP = "blur(0px)";

/** ♥ on the card: the page decides what it does (like, add to «Вподобане», remove). */
export interface CardHeart {
  pressed: boolean;
  label: string;
  onToggle: () => void;
}

/**
 * A button in the photo's corner of a tile INSTEAD of ♥ («Вподобане»: «✕» removes the product
 * at once). Same place, round white background and size as ♥.
 */
export interface CardCornerAction {
  /** The full aria-label and title, e.g. «Прибрати з вподобаного «Сукня»». */
  label: string;
  onClick: () => void;
}

/** What starts a drag of the swipe card (motion listens natively on the card). */
const DRAG_START_EVENTS = ["pointerdown", "mousedown", "touchstart"] as const;

/** Keeps a click inside the card from flipping it, opening the product or starting a swipe. */
export const stop = (event: SyntheticEvent) => event.stopPropagation();

/**
 * The swipe card listens to the native pointer starts (motion's drag) before React's events:
 * stop them at the control itself, so pressing it never starts a swipe.
 */
export function useNoDragStart(
  ref: RefObject<HTMLElement | null>,
  key: unknown,
) {
  useEffect(() => {
    const element = ref.current;
    if (element === null) return;
    const stopNative = (event: Event) => event.stopPropagation();
    for (const type of DRAG_START_EVENTS)
      element.addEventListener(type, stopNative);
    return () => {
      for (const type of DRAG_START_EVENTS)
        element.removeEventListener(type, stopNative);
    };
  }, [ref, key]);
}

/**
 * Photo with a placeholder on error; the text and the buttons keep working (US-08.2 S2, NFR-10).
 * With `onError` (the catalogue and the swipe feed) the page is told, and it hides the card.
 */
export function ProductPhoto({
  url,
  alt,
  onError,
}: {
  url: string;
  alt: string;
  onError?: () => void;
}) {
  const [failed, setFailed] = useState(url.trim() === "");
  useEffect(() => {
    if (failed) onError?.();
  }, [failed, onError]);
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
      loading="lazy"
      decoding="async"
      referrerPolicy="no-referrer"
      onError={() => setFailed(true)}
    />
  );
}

/**
 * The photo of the front with ♥ in its corner. `overlay` lies over its centre, outside the
 * blur («Вподобане» asks «Видалити?» there).
 */
export function CardPhoto({
  card,
  photoStub,
  photoBlurred,
  overlay,
  heart,
  cornerAction,
  onPhotoError,
}: {
  card: FeedCard;
  photoStub?: string;
  photoBlurred?: boolean;
  overlay?: ReactNode;
  heart?: CardHeart;
  /** Takes the place of ♥ (then no ♥ is shown). */
  cornerAction?: CardCornerAction;
  /** The photo did not load (the catalogue and the swipe feed then hide the card). */
  onPhotoError?: () => void;
}) {
  const reduceMotion = useReducedMotion() ?? false;
  return (
    <div className={styles.photoArea}>
      <motion.div
        className={styles.photoBox}
        // Only a card that is asked to blur gets a filter: the others keep a plain box.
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
          <ProductPhoto
            key={card.photoUrl}
            url={card.photoUrl}
            alt={card.name}
            onError={onPhotoError}
          />
        )}
      </motion.div>
      {overlay !== undefined && (
        <div className={styles.photoOverlay}>{overlay}</div>
      )}
      {/* «−25%» of a brand's sale in the top left corner (♥ is in the right one). */}
      <SaleBadge card={card} />
      {cornerAction !== undefined ? (
        <CornerActionButton action={cornerAction} />
      ) : (
        heart !== undefined && <HeartButton heart={heart} />
      )}
    </div>
  );
}

/** ♥: filled when pressed. Never flips the card, opens the product or starts a swipe. */
export function HeartButton({
  heart,
  placement = "photo",
}: {
  heart: CardHeart;
  /** On the photo's corner (front) or in the row of buttons (back). */
  placement?: "photo" | "row";
}) {
  const ref = useRef<HTMLButtonElement>(null);
  useNoDragStart(ref, heart.pressed);
  return (
    <button
      ref={ref}
      type="button"
      className={styles.heart}
      data-placement={placement}
      aria-label={heart.label}
      aria-pressed={heart.pressed}
      title={heart.label}
      data-no-swipe=""
      draggable={false}
      onPointerDown={stop}
      onClick={(event) => {
        stop(event);
        heart.onToggle();
      }}
    >
      <HeartIcon fill={heart.pressed ? "currentColor" : "none"} />
    </button>
  );
}

/**
 * «✕» in the photo's corner: the look of ♥ (the same class), a thin cross instead of the heart.
 * Never opens the product, flips the card or starts a swipe.
 */
export function CornerActionButton({ action }: { action: CardCornerAction }) {
  const ref = useRef<HTMLButtonElement>(null);
  useNoDragStart(ref, action.label);
  return <CornerActionButtonView action={action} buttonRef={ref} />;
}

/** Hook-free markup of CornerActionButton (the tests call it in node). */
export function CornerActionButtonView({
  action,
  buttonRef,
}: {
  action: CardCornerAction;
  buttonRef?: RefObject<HTMLButtonElement | null>;
}) {
  return (
    <button
      ref={buttonRef}
      type="button"
      className={styles.heart}
      data-placement="photo"
      data-corner-action=""
      aria-label={action.label}
      title={action.label}
      data-no-swipe=""
      draggable={false}
      onPointerDown={stop}
      onClick={(event) => {
        stop(event);
        action.onClick();
      }}
    >
      <CloseIcon />
    </button>
  );
}

/**
 * «Перейти на сайт бренду ↗»: the product's page via withUtm, in a new tab (US-19, US-32).
 * Never starts a swipe, never likes, never flips; counts a click on the brand. Nothing
 * without a valid product URL.
 */
export function BrandSiteLink({
  card,
}: {
  card: Pick<FeedCard, "name" | "brandName" | "productUrl">;
}) {
  const ref = useRef<HTMLAnchorElement>(null);
  const href = withUtm(card.productUrl);
  useNoDragStart(ref, href);
  if (href === null) return null;
  return (
    <a
      ref={ref}
      className={styles.brandSite}
      href={href}
      target="_blank"
      rel="noopener noreferrer"
      aria-label={savedProductsTexts.goToBrandSiteLabel(card.name)}
      title={savedProductsTexts.goToBrandSiteLabel(card.name)}
      data-no-swipe=""
      draggable={false}
      onPointerDown={stop}
      onClick={(event) => {
        stop(event);
        recordBrandClick(card.brandName);
      }}
    >
      {savedProductsTexts.goToBrandSite}
      <ExternalLinkIcon className={styles.brandSiteIcon} aria-hidden="true" />
    </a>
  );
}

/**
 * The brand name on both sides of the card: a link to the brand's site (the home page from
 * the product URL, brandSiteHref) in a new tab. Never starts a swipe, never flips, never opens
 * the full card; counts a click on the brand. Plain text without a valid product URL.
 */
export function BrandName({
  card,
}: {
  card: Pick<FeedCard, "brandName" | "productUrl">;
}) {
  const ref = useRef<HTMLAnchorElement>(null);
  const href = brandSiteHref(card.productUrl);
  useNoDragStart(ref, href);
  if (href === null) {
    return (
      <p className={styles.brand} title={card.brandName}>
        {card.brandName}
      </p>
    );
  }
  return (
    <a
      ref={ref}
      className={`${styles.brand} ${styles.brandLink}`}
      href={href}
      target="_blank"
      rel="noopener noreferrer"
      aria-label={t.brandSiteLabel(card.brandName.replace(/\s+/gu, " ").trim())}
      title={card.brandName}
      data-no-swipe=""
      draggable={false}
      onPointerDown={stop}
      onClick={(event) => {
        stop(event);
        recordBrandClick(card.brandName);
      }}
    >
      {card.brandName}
    </a>
  );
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

/** The product's colours: a circle of each and its name. Nothing without colours. */
/**
 * The colours of a model on the open card (colour switching): `colors` its colours, `activeId`
 * the card shown, `onSelect` shows the card of another colour.
 */
export interface ColorSwitch {
  colors: readonly ModelColor[];
  activeId: string;
  onSelect: (productId: string) => void;
}

export function ColorList({
  colors,
  model,
}: {
  colors: readonly ProductColor[] | undefined;
  /** The open card of a colour of a model: the circles become buttons. */
  model?: ColorSwitch;
}) {
  if (model !== undefined && model.colors.length > 1) {
    return <ColorButtons {...model} />;
  }
  if (colors === undefined || colors.length === 0) return null;
  return (
    <ul className={styles.colors} aria-label={t.colors}>
      {colors.map((color) => (
        <ColorSwatch key={color.name} color={color} />
      ))}
    </ul>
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

/**
 * The colours of a model as circles, the shown one outlined and named after them. A colour
 * with a card of its own is a button that shows that card; one that can't be ordered now is
 * grey and struck through, still a button (its card says «Немає в наявності»). A colour
 * without a card (no photo of its own at the brand) is a plain circle, as on any card.
 */
function ColorButtons({ colors, activeId, onSelect }: ColorSwitch) {
  const active = colors.find((color) => color.productId === activeId);
  const activeIndex = colors.findIndex((color) => color.productId === activeId);
  return (
    <div className={styles.colorSwitch}>
      <ul className={styles.colors} aria-label={t.colors}>
        {colors.map((color) => {
          const hex =
            color.hex !== null && HEX_COLOR.test(color.hex) ? color.hex : null;
          const isActive = color.productId === activeId;
          const swatchProps = {
            "data-unknown": hex === null,
            "data-active": isActive,
            "data-sold-out": !color.available,
            // The product's own colour comes from the data, not from the palette tokens.
            style:
              hex !== null ? ({ "--swatch": hex } as CSSProperties) : undefined,
            title: color.available ? color.label : t.colorSoldOut(color.label),
          };
          return (
            <li key={color.colorKey} className={styles.modelColor}>
              {isSelectableColor(color) ? (
                <button
                  type="button"
                  className={styles.colorButton}
                  aria-label={
                    color.available ? color.label : t.colorSoldOut(color.label)
                  }
                  aria-pressed={isActive}
                  data-color-product={color.productId}
                  onClick={() => {
                    if (!isActive) onSelect(color.productId);
                  }}
                  {...swatchProps}
                >
                  <span className={styles.colorSwatch} aria-hidden="true" />
                </button>
              ) : (
                <span
                  className={styles.colorButton}
                  data-static="true"
                  aria-label={color.label}
                  role="img"
                  {...swatchProps}
                >
                  <span className={styles.colorSwatch} aria-hidden="true" />
                </span>
              )}
            </li>
          );
        })}
      </ul>
      {active !== undefined && (
        <p
          className={styles.colorName}
          aria-live="polite"
          // Under its own circle: the CSS places it by the circle's position in the row.
          data-first={activeIndex === 0 || undefined}
          style={{ "--color-index": activeIndex } as CSSProperties}
        >
          {active.label}
        </p>
      )}
    </div>
  );
}

/**
 * The one line under the sizes: «Немає в наявності» when every size is sold out, «Залишився
 * лише розмір M» / «Лише 2 розміри в наявності» when one or two are left (fewSizesInStock),
 * else nothing. The sold-out circles themselves carry no text.
 */
export function AvailabilityLine({
  sizes,
  soldOut = false,
}: {
  sizes: readonly ProductSize[] | undefined;
  /** The colour shown can't be ordered now (colour switching), whatever its sizes say. */
  soldOut?: boolean;
}) {
  if (soldOut || stockHint(sizes)?.kind === "none") {
    return (
      <p className={styles.availability} data-kind="none">
        {t.stockNone}
      </p>
    );
  }
  const few = fewSizesInStock(sizes);
  if (few === null) return null;
  return (
    <p className={styles.availability} data-kind="few">
      {few.kind === "one"
        ? t.onlySizeLeft(few.label)
        : t.fewSizesLeft(few.count)}
    </p>
  );
}

/**
 * The name's length for the back's name row (ProductCard.module.css .back .backColumns): a
 * long name gets a smaller font there, never cut.
 */
export function nameRowStyle(name: string): CSSProperties {
  return { "--name-chars": Array.from(name).length } as CSSProperties;
}

/** How long a name is, for the open card's front (ProductCard.module.css: its font size). */
export type NameLength = "short" | "medium" | "long";

/** Up to 20 characters: short; 21–40: medium; more: long. */
export function nameLength(name: string): NameLength {
  const chars = Array.from(name.trim()).length;
  if (chars <= 20) return "short";
  if (chars <= 40) return "medium";
  return "long";
}
