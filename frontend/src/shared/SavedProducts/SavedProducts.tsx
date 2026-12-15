import {
  useEffect,
  useReducer,
  useRef,
  type Dispatch,
  type ReactNode,
  type Ref,
} from "react";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import { Link, useSearchParams } from "react-router";
import { isNearLimit } from "../favoritesLimit";
import {
  favoritesLimitTexts as limitTexts,
  savedProductsTexts as t,
} from "../messages";
import { ProductTile } from "../ProductCard/ProductTile";
import type { DetailedProduct } from "../productLists";
import { ClearAllButton } from "./ClearAllButton";
import { clampPage, pageInUrl, pageSlice, totalPagesOf } from "../pagination";
import { PaginationView, usePageScroll } from "../Pagination/Pagination";
import { ProductModal } from "./ProductModal";
import {
  initialSavedProductsState,
  savedProductsReducer,
  type SavedProductsAction,
  type SavedProductsState,
} from "./savedProductsState";
import styles from "./SavedProducts.module.css";

interface SavedProductsProps {
  titleId: string;
  title: string;
  items: readonly DetailedProduct[];
  emptyText: string;
  /** Links of the empty state; the first one is the main action. */
  emptyLinks: readonly { to: string; text: string }[];
  /** Accessible name of the list. */
  listLabel: string;
  /** Start of the aria-label of «✕» on each tile (+ «назва товару»), which removes the product. */
  removeLabel: string;
  /** Called by «✕» of a tile: the product leaves the list at once, no confirmation. */
  onRemove: (id: string) => void;
  /** «Вподобане»: the limit, shown as «18 з 50» instead of the product count. */
  limit?: number;
  /** «Вподобане»: how to keep more (FavoritesUpsell), under the title row. */
  limitHint?: ReactNode;
  /** «Очистити все» right of the title (/favorites), only while the list has products. */
  onClearAll?: () => void;
  /**
   * /favorites: the page draws the title itself (SavedProductsTitle) above its tabs; here only
   * «Очистити все» is left, on its own row, right-aligned.
   */
  titleOutside?: boolean;
  /** Above the grid (/favorites: «Подешевшало: 3 речі», a filter toggle). */
  aboveGrid?: ReactNode;
  /** Only these products are in the grid (a filter); null / omitted = all. */
  only?: ReadonlySet<string> | null;
  /** Under a tile, outside the shared card (/favorites: «Подешевшало на 300 грн»). */
  itemNote?: (item: DetailedProduct) => ReactNode;
}

const NO_SEARCH = new URLSearchParams();

/** Where the focus goes after the next render. */
export type FocusTarget = { kind: "card"; id: string } | { kind: "title" };

type SavedProductsViewProps = SavedProductsProps & {
  state: SavedProductsState;
  dispatch: Dispatch<SavedProductsAction>;
  reduceMotion: boolean;
  /** Asks to move the focus once the update is on the screen. */
  requestFocus: (target: FocusTarget) => void;
  /**
   * The URL's query string: its ?page= picks the page of a list of more than 36 products
   * (the pages under the grid keep it). None = page 1.
   */
  search?: URLSearchParams;
  /** The title, for the scroll of a page link. */
  titleRef?: Ref<HTMLHeadingElement>;
};

/** The element the focus goes to for a product: the «open the card» button of its tile. */
export const focusSelector = (id: string) =>
  `[data-open-product="${CSS.escape(id)}"]`;

/**
 * The markup of the page, without hooks. Exported for the tests, which read its element
 * tree in node (there is no DOM test library in the project). Use SavedProducts.
 */
export function SavedProductsView({
  titleId,
  title,
  items,
  emptyText,
  emptyLinks,
  listLabel,
  removeLabel,
  onRemove,
  limit,
  limitHint,
  onClearAll,
  titleOutside = false,
  aboveGrid,
  only = null,
  itemNote,
  state,
  dispatch,
  reduceMotion,
  requestFocus,
  search = NO_SEARCH,
  titleRef,
}: SavedProductsViewProps) {
  // Up to 36 products: one grid, no pages. More: 36 a page, ?page= in the URL.
  const visible =
    only === null ? items : items.filter((item) => only.has(item.id));
  const totalPages = totalPagesOf(visible.length);
  const page = clampPage(pageInUrl(search), totalPages);
  const shown = totalPages > 1 ? pageSlice(visible, page) : visible;
  const openItem = items.find((item) => item.id === state.openId) ?? null;

  const remove = (id: string) => {
    // The focus goes to the next card (or the previous one for the last; the title if none).
    const index = shown.findIndex((item) => item.id === id);
    const neighbour = shown[index + 1] ?? shown[index - 1];
    onRemove(id);
    if (state.openId === id) dispatch({ type: "close" });
    requestFocus(
      neighbour !== undefined
        ? { kind: "card", id: neighbour.id }
        : { kind: "title" },
    );
  };

  const clearAll = onClearAll !== undefined && items.length > 0 && (
    <ClearAllButton
      onClear={() => {
        onClearAll();
        if (state.openId !== null) dispatch({ type: "close" });
        requestFocus({ kind: "title" });
      }}
    />
  );

  return (
    <section className={styles.page} aria-labelledby={titleId}>
      {titleOutside ? (
        clearAll && <div className={styles.head}>{clearAll}</div>
      ) : (
        <div className={styles.head}>
          <SavedProductsTitle
            titleId={titleId}
            title={title}
            count={items.length}
            limit={limit}
            titleRef={titleRef}
          />
          {clearAll}
        </div>
      )}
      {limitHint !== undefined && limitHint !== null && (
        <div className={styles.limitHint}>{limitHint}</div>
      )}

      {items.length > 0 && aboveGrid}

      {items.length === 0 ? (
        <div className={styles.empty}>
          <p className={styles.emptyText}>{emptyText}</p>
          <div className={styles.emptyLinks}>
            {emptyLinks.map((link, index) => (
              <Link
                key={link.to}
                to={link.to}
                className={
                  index === 0 ? styles.primaryLink : styles.secondaryButton
                }
              >
                {link.text}
              </Link>
            ))}
          </div>
        </div>
      ) : (
        <ul className={styles.grid} aria-label={listLabel}>
          <AnimatePresence initial={false}>
            {shown.map((item) => {
              const open = () => dispatch({ type: "open", id: item.id });
              return (
                <motion.li
                  key={item.id}
                  className={styles.item}
                  layout={!reduceMotion}
                  exit={
                    reduceMotion ? { opacity: 0 } : { opacity: 0, scale: 0.92 }
                  }
                  transition={{ duration: reduceMotion ? 0 : 0.25 }}
                >
                  {/* The same tile as in the catalogue; «✕» instead of ♥ removes at once. */}
                  <ProductTile
                    card={item}
                    cornerAction={{
                      label: t.removeItemLabel(removeLabel, item.name),
                      onClick: () => remove(item.id),
                    }}
                    onOpen={open}
                  />
                  {itemNote?.(item)}
                </motion.li>
              );
            })}
          </AnimatePresence>
        </ul>
      )}

      <PaginationView
        page={page}
        totalPages={totalPages}
        totalItems={visible.length}
        search={search}
      />

      <ProductModal
        product={openItem}
        onClose={() => dispatch({ type: "close" })}
      />
    </section>
  );
}

/**
 * A page with a grid of saved products: the shared ProductTile of the catalogue (photo with «✕»
 * instead of ♥, name, colours, brand, price, sizes). A click on the tile opens the
 * OpenProductCard over the page; «✕» removes the product at once, without asking. Phone: 2 in a row; tablet: 3; laptop: 4 — as in the
 * catalogue.
 */
/**
 * The page title with its count: «Вподобане 18 з 50» (with a limit) or «Кошик 3». Drawn by
 * SavedProductsView, or by the page itself when it puts something between the title and the
 * list (/favorites: the tabs), with the same look.
 */
export function SavedProductsTitle({
  titleId,
  title,
  count,
  limit,
  titleRef,
}: {
  titleId: string;
  title: string;
  count: number;
  limit?: number;
  titleRef?: Ref<HTMLHeadingElement>;
}) {
  return (
    <h1 id={titleId} ref={titleRef} className={styles.title} tabIndex={-1}>
      {title}
      {limit !== undefined ? (
        <span
          className={styles.count}
          data-warning={isNearLimit(count, limit) || undefined}
          aria-label={limitTexts.counterLabel(count, limit)}
        >
          {limitTexts.counter(count, limit)}
        </span>
      ) : (
        count > 0 && <span className={styles.count}>{t.count(count)}</span>
      )}
    </h1>
  );
}

export function SavedProducts(props: SavedProductsProps) {
  const [state, dispatch] = useReducer(
    savedProductsReducer,
    initialSavedProductsState,
  );
  const reduceMotion = useReducedMotion() ?? false;
  const pendingFocus = useRef<FocusTarget | null>(null);
  const { titleId } = props;
  const [search] = useSearchParams();
  // A page link (more than 36 products) scrolls back to the title.
  const titleRef = useRef<HTMLHeadingElement>(null);
  usePageScroll(titleRef);

  // After every render: move the focus asked for by the last action, if any.
  useEffect(() => {
    const target = pendingFocus.current;
    if (target === null) return;
    pendingFocus.current = null;
    const element =
      target.kind === "title"
        ? document.getElementById(titleId)
        : document.querySelector<HTMLElement>(focusSelector(target.id));
    element?.focus();
  });

  return (
    <SavedProductsView
      {...props}
      state={state}
      dispatch={dispatch}
      reduceMotion={reduceMotion}
      search={search}
      titleRef={titleRef}
      requestFocus={(target) => {
        pendingFocus.current = target;
      }}
    />
  );
}
