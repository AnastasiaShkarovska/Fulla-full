import {
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type Ref,
  type SyntheticEvent,
} from "react";
import type { ProductSize } from "../../api/types";
import { productCardTexts as t } from "../messages.uk";
import {
  lowStockQuantity,
  stockHint,
  uniqueSizes,
  type StockHint,
} from "../sizes";
import styles from "./SizeRow.module.css";

/**
 * How many circles fit in one line of `available` px: all of them, or as many as still leave
 * room for the «+N» circle. `widths` are the circles in order, `gap` the space between two.
 */
export function fitSizes(
  widths: readonly number[],
  gap: number,
  available: number,
  moreWidth: number,
): number {
  const total = widths.reduce(
    (sum, width, index) => sum + width + (index > 0 ? gap : 0),
    0,
  );
  if (total <= available) return widths.length;
  let used = moreWidth;
  let count = 0;
  for (const width of widths) {
    if (used + gap + width > available) break;
    used += gap + width;
    count += 1;
  }
  return count;
}

/** Tile: small circles, right of the price. Card: a bit larger, under the price. */
export type SizeRowVariant = "tile" | "card";

interface SizeRowViewProps {
  /**
   * The circles, every size once in the size order (uniqueSizes): sold-out ones grey and struck
   * through, on the tile and on the card alike.
   */
  sizes: readonly ProductSize[];
  hint: StockHint | null;
  /** How many circles fit in one line; the rest is behind the «+N» button. */
  visible: number;
  variant: SizeRowVariant;
  /** «+N» was pressed: every circle is shown, wrapping onto more lines, and «−» folds them. */
  expanded?: boolean;
  onToggle?: () => void;
  rowRef?: Ref<HTMLDivElement>;
  measureRef?: Ref<HTMLUListElement>;
  moreRef?: Ref<HTMLButtonElement>;
}

/** Keeps a click on «+N» / «−» from flipping the card or opening the product. */
const stop = (event: SyntheticEvent) => event.stopPropagation();

/** The markup without hooks (the tests read it in node). Use SizeRow. */
export function SizeRowView({
  sizes,
  hint,
  visible,
  variant,
  expanded = false,
  onToggle,
  rowRef,
  measureRef,
  moreRef,
}: SizeRowViewProps) {
  if (hint?.kind === "none") {
    return (
      <p className={styles.none} data-variant={variant}>
        {t.stockNone}
      </p>
    );
  }
  const hidden = sizes.length - visible;
  const shown = expanded ? sizes : sizes.slice(0, visible);
  // The label names only the sizes in stock; a sold-out circle says so in its own label.
  const inStock = sizes.filter((size) => size.available);
  // Any red badge: a wider gap, so a badge never covers the next circle.
  const hasBadges = sizes.some((size) => lowStockQuantity(size) !== null);
  return (
    <div
      ref={rowRef}
      className={styles.row}
      data-variant={variant}
      data-badges={hasBadges}
      data-expanded={expanded}
    >
      <div className={styles.group}>
        <ul
          className={styles.list}
          aria-label={t.sizesInStockLabel(inStock.map((size) => size.label))}
        >
          {shown.map((size) => (
            <SizeDot key={size.label} size={size} labelled />
          ))}
          {hidden > 0 && (
            <li className={styles.moreItem}>
              {/* Not part of the swipe: data-no-swipe keeps the feed's keys off it, the
                  pointer starts stop here (SizeRow) and the click neither flips the card nor
                  opens the product. */}
              <button
                ref={moreRef}
                type="button"
                className={styles.more}
                aria-expanded={expanded}
                aria-label={
                  expanded ? t.lessSizesLabel : t.moreSizesLabel(hidden)
                }
                title={expanded ? t.lessSizesLabel : t.moreSizesLabel(hidden)}
                data-no-swipe=""
                draggable={false}
                onPointerDown={stop}
                onClick={(event) => {
                  event.stopPropagation();
                  onToggle?.();
                }}
              >
                {expanded ? t.lessSizes : t.moreSizes(hidden)}
              </button>
            </li>
          )}
        </ul>
      </div>
      {/* All circles and a «+N», invisible: only to measure what fits. */}
      <ul ref={measureRef} className={styles.measure} aria-hidden="true">
        {sizes.map((size) => (
          <SizeDot key={size.label} size={size} labelled={false} />
        ))}
        <li className={styles.more}>{t.moreSizes(sizes.length)}</li>
      </ul>
    </div>
  );
}

/**
 * One size circle: grey and struck through when sold out; with a small badge of ITS OWN items
 * left when the source states 1–2 (lowStockQuantity). Such a circle shows «Залишилось 1 шт.» on
 * hover and when tapped or focused (it takes focus, and a tap on it never flips the card).
 * `labelled`: the visible copy names the state for screen readers (the badge itself is hidden
 * from them).
 */
function SizeDot({ size, labelled }: { size: ProductSize; labelled: boolean }) {
  const count = lowStockQuantity(size);
  let label: string | undefined;
  if (labelled && !size.available) label = t.soldOutSizeLabel(size.label);
  if (labelled && count !== null)
    label = t.lowStockSizeLabel(size.label, count);
  return (
    <li
      className={styles.dot}
      data-available={size.available}
      aria-label={label}
      {...(count === null
        ? {}
        : {
            tabIndex: 0,
            title: t.lowStockNote(count),
            "data-low-stock": "",
            "data-no-flip": "",
          })}
    >
      {size.label}
      {count !== null && (
        <>
          <span className={styles.badge} aria-hidden="true">
            {count}
          </span>
          <span className={styles.tip} aria-hidden="true">
            {t.lowStockNote(count)}
          </span>
        </>
      )}
    </li>
  );
}

/** What starts a drag of the swipe card: stopped at «+N», like at «На сайт бренду». */
const DRAG_START_EVENTS = ["pointerdown", "mousedown", "touchstart"] as const;

/**
 * Every size as a circle in the size order (XXS … 6XL, then ranges, numbers ascending), on the
 * tile and on the card alike: sold-out ones grey and struck through, like on the brands' sites.
 * One line; what does not fit is behind the «+N» button, which shows the rest wrapping onto
 * more lines, and «−» folds them back. A size whose exact count the source states as 1–4 gets
 * its own red badge. All sold out: a small grey «Немає в наявності». Nothing for cards without
 * sizes (brand-made cards). The circles are not buttons: the swipe goes through them.
 */
export function SizeRow({
  sizes,
  variant,
}: {
  sizes: readonly ProductSize[] | undefined;
  variant: SizeRowVariant;
}) {
  const shown = uniqueSizes(sizes ?? []);
  const hint = stockHint(sizes);
  const [visible, setVisible] = useState(shown.length);
  const [expanded, setExpanded] = useState(false);
  const rowRef = useRef<HTMLDivElement>(null);
  const measureRef = useRef<HTMLUListElement>(null);
  const moreRef = useRef<HTMLButtonElement>(null);
  const key = shown
    .map(
      (size) =>
        `${size.label}:${String(size.available)}:${String(size.quantity)}`,
    )
    .join("|");

  useLayoutEffect(() => {
    const row = rowRef.current;
    const measure = measureRef.current;
    if (row === null || measure === null) return;
    const update = () => {
      // Expanded, the row wraps and its width says nothing about one line: keep the count of
      // the folded row, so «−» gives back exactly the same «+N».
      if (row.dataset.expanded === "true") return;
      const dots = [...measure.children] as HTMLElement[];
      const more = dots.pop();
      const gap = parseFloat(getComputedStyle(measure).columnGap) || 0;
      // The circles get the row's content width: its padding is the room for the badges.
      const rowStyle = getComputedStyle(row);
      const padding =
        (parseFloat(rowStyle.paddingLeft) || 0) +
        (parseFloat(rowStyle.paddingRight) || 0);
      setVisible(
        fitSizes(
          // offsetWidth: the layout width, not changed by a transform (the tile's entrance
          // animation), so a measure during the animation is already right.
          dots.map((dot) => dot.offsetWidth),
          gap,
          row.clientWidth - padding,
          more?.offsetWidth ?? 0,
        ),
      );
    };
    update();
    const observer = new ResizeObserver(update);
    observer.observe(row);
    // The web font changes the circles' widths but not the row's: measure again once it is in.
    let active = true;
    void document.fonts?.ready.then(() => {
      if (active) update();
    });
    return () => {
      active = false;
      observer.disconnect();
    };
  }, [key, expanded]);

  // The swipe card listens to the native pointer starts (motion's drag), before React's own
  // events: stop them at the button itself, so pressing «+N» never starts a swipe.
  const hasMore = visible < shown.length;
  useEffect(() => {
    const button = moreRef.current;
    if (button === null) return;
    const stopNative = (event: Event) => event.stopPropagation();
    for (const type of DRAG_START_EVENTS)
      button.addEventListener(type, stopNative);
    return () => {
      for (const type of DRAG_START_EVENTS)
        button.removeEventListener(type, stopNative);
    };
  }, [hasMore]);

  if (hint === null && shown.length === 0) return null;
  return (
    <SizeRowView
      sizes={shown}
      hint={hint}
      visible={Math.min(visible, shown.length)}
      variant={variant}
      expanded={expanded && hasMore}
      onToggle={() => setExpanded((open) => !open)}
      rowRef={rowRef}
      measureRef={measureRef}
      moreRef={moreRef}
    />
  );
}
