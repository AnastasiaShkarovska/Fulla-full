import {
  useEffect,
  useReducer,
  useRef,
  useState,
  type Dispatch,
  type KeyboardEvent,
  type ReactNode,
} from "react";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import { Link } from "react-router";
import { CloseIcon } from "../icons";
import { isNearLimit } from "../favoritesLimit";
import {
  favoritesLimitTexts as limitTexts,
  productCardTexts,
  savedProductsTexts as t,
} from "../messages.uk";
import { formatPrice } from "../price";
import type { DetailedProduct } from "../productLists";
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
  /** aria-label of the round «✕» in the top right corner of each card. */
  removeLabel: string;
  /** Called by the «✕» of a card: the product leaves the list at once. */
  onRemove: (id: string) => void;
  /** «Вподобане»: the limit, shown as «18 з 25» instead of the product count. */
  limit?: number;
  /** A small line right under the title (/favorites: «FULLA не продає товари…»). */
  note?: ReactNode;
}

/** Where the focus goes after the next render. */
export type FocusTarget = { kind: "card"; id: string } | { kind: "title" };

type SavedProductsViewProps = SavedProductsProps & {
  state: SavedProductsState;
  dispatch: Dispatch<SavedProductsAction>;
  reduceMotion: boolean;
  /** Asks to move the focus once the update is on the screen. */
  requestFocus: (target: FocusTarget) => void;
};

/** `data-focus-key` of a card: how the focus finds it after a render. */
export const focusKey = (id: string) => `card:${id}`;

/** Photo with a placeholder on error; the card and its «✕» keep working (NFR-10). */
function SavedPhoto({ url, alt }: { url: string; alt: string }) {
  const [failed, setFailed] = useState(url.trim() === "");
  if (failed) {
    return (
      <div
        className={styles.photoPlaceholder}
        role="img"
        aria-label={productCardTexts.photoPlaceholder}
      >
        <span aria-hidden="true">FULLA</span>
        <span>{productCardTexts.photoPlaceholder}</span>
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
  note,
  state,
  dispatch,
  reduceMotion,
  requestFocus,
}: SavedProductsViewProps) {
  const openItem = items.find((item) => item.id === state.openId) ?? null;

  const remove = (id: string) => {
    // The focus goes to the next card (or the previous one for the last; the title if none).
    const index = items.findIndex((item) => item.id === id);
    const neighbour = items[index + 1] ?? items[index - 1];
    onRemove(id);
    if (state.openId === id) dispatch({ type: "close" });
    requestFocus(
      neighbour !== undefined
        ? { kind: "card", id: neighbour.id }
        : { kind: "title" },
    );
  };

  return (
    <section className={styles.page} aria-labelledby={titleId}>
      <h1 id={titleId} className={styles.title} tabIndex={-1}>
        {title}
        {limit !== undefined ? (
          <span
            className={styles.count}
            data-warning={isNearLimit(items.length, limit) || undefined}
            aria-label={limitTexts.counterLabel(items.length, limit)}
          >
            {limitTexts.counter(items.length, limit)}
          </span>
        ) : (
          items.length > 0 && (
            <span className={styles.count}>{t.count(items.length)}</span>
          )
        )}
      </h1>
      {note}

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
            {items.map((item) => {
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
                  <div className={styles.cardBox}>
                    {/* The whole card opens the full card over the page. */}
                    <div
                      className={styles.cardButton}
                      role="button"
                      tabIndex={0}
                      aria-label={t.openCardLabel(item.name)}
                      data-focus-key={focusKey(item.id)}
                      onClick={open}
                      onKeyDown={(event: KeyboardEvent<HTMLDivElement>) => {
                        if (event.key !== "Enter" && event.key !== " ") return;
                        event.preventDefault(); // Space must not scroll the page.
                        open();
                      }}
                    >
                      <article className={styles.card}>
                        <div className={styles.photoBox}>
                          <SavedPhoto
                            key={item.photoUrl}
                            url={item.photoUrl}
                            alt={item.name}
                          />
                        </div>
                        <div className={styles.info}>
                          <h2 className={styles.name} title={item.name}>
                            {item.name}
                          </h2>
                          <p className={styles.brand} title={item.brandName}>
                            {item.brandName}
                          </p>
                          <p className={styles.price}>
                            {formatPrice(item.priceUah)}
                          </p>
                        </div>
                      </article>
                    </div>
                    <button
                      type="button"
                      className={styles.removeButton}
                      aria-label={removeLabel}
                      title={removeLabel}
                      onClick={(event) => {
                        event.stopPropagation(); // never opens the card
                        remove(item.id);
                      }}
                    >
                      <CloseIcon />
                    </button>
                  </div>
                </motion.li>
              );
            })}
          </AnimatePresence>
        </ul>
      )}

      <ProductModal
        product={openItem}
        onClose={() => dispatch({ type: "close" })}
      />
    </section>
  );
}

/**
 * A page with a grid of saved products: compact cards with the photo, name, brand and price.
 * A click on the card opens the full card (with «Перейти на сайт бренду») over the page; the
 * round «✕» in the top right corner removes the product. Phone: one column; tablet: 3 in a
 * row; laptop: 4.
 */
export function SavedProducts(props: SavedProductsProps) {
  const [state, dispatch] = useReducer(
    savedProductsReducer,
    initialSavedProductsState,
  );
  const reduceMotion = useReducedMotion() ?? false;
  const pendingFocus = useRef<FocusTarget | null>(null);
  const { titleId } = props;

  // After every render: move the focus asked for by the last action, if any.
  useEffect(() => {
    const target = pendingFocus.current;
    if (target === null) return;
    pendingFocus.current = null;
    const element =
      target.kind === "title"
        ? document.getElementById(titleId)
        : document.querySelector<HTMLElement>(
            `[data-focus-key="${CSS.escape(focusKey(target.id))}"]`,
          );
    element?.focus();
  });

  return (
    <SavedProductsView
      {...props}
      state={state}
      dispatch={dispatch}
      reduceMotion={reduceMotion}
      requestFocus={(target) => {
        pendingFocus.current = target;
      }}
    />
  );
}
