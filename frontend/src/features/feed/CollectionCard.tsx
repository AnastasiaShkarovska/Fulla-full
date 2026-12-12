/**
 * A collection card in the swipe feed (ADR-0031 п. 8). Not a product card: a page-level
 * wrapper with the products' photos; the products themselves are shown only by the shared
 * ProductTile / OpenProductCard (CLAUDE.md §5.5) in the collection's dialog.
 *
 * Swipe right or «Сподобалось» adds every product to «Вподобане» (under its limit); swipe left
 * or «Не сьогодні» skips the collection; a click opens it.
 */
import { useEffect, useRef, useState, type ReactNode } from "react";
import {
  animate,
  motion,
  useMotionValue,
  useReducedMotion,
  useTransform,
  type PanInfo,
} from "motion/react";
import type { FeedCard } from "../../api/types";
import { CloseIcon } from "../../shared/icons";
import { TryOnOutfitButton } from "../../shared/plus/TryOn";
import { feedRankingTexts as rt } from "../../shared/messages";
import { favoriteList, useProductList } from "../../shared/productLists";
import { ProductModal } from "../../shared/SavedProducts/ProductModal";
import { CatalogTileView, likeFromCatalog } from "../catalog/CatalogTile";
import type { SwipeDirection } from "./SwipeCard";
import styles from "./FeedPage.module.css";
import { SaleBadge, SalePrice } from "../../shared/SalePrice/SalePrice";

const SWIPE_DISTANCE = 120;
const SWIPE_VELOCITY = 600;

interface CollectionCardProps {
  theme: string;
  items: readonly FeedCard[];
  /** A swipe past the threshold (the buttons call the page directly). */
  onSwipe: (direction: SwipeDirection) => void;
  /** Set by the page after a decision: the card flies off to that side, then onExited. */
  exit: SwipeDirection | null;
  onExited: () => void;
  onOpen: () => void;
}

/** The card on the deck: the title, the count and up to four photos. */
export function CollectionCard({
  theme,
  items,
  onSwipe,
  exit,
  onExited,
  onOpen,
}: CollectionCardProps) {
  const reduceMotion = useReducedMotion() ?? false;
  const x = useMotionValue(0);
  const rotate = useTransform(
    x,
    [-300, 0, 300],
    reduceMotion ? [0, 0, 0] : [-14, 0, 14],
  );
  const dragged = useRef(false);
  const onExitedRef = useRef(onExited);
  useEffect(() => {
    onExitedRef.current = onExited;
  });

  useEffect(() => {
    if (exit === null) return;
    let cancelled = false;
    const distance = window.innerWidth + 400;
    const controls = animate(
      x,
      exit === "right" ? distance : -distance,
      reduceMotion ? { duration: 0 } : { duration: 0.32, ease: "easeIn" },
    );
    controls.then(() => {
      if (!cancelled) onExitedRef.current();
    });
    return () => {
      cancelled = true;
      controls.stop();
    };
  }, [exit, reduceMotion, x]);

  function handleDragEnd(
    _event: PointerEvent | MouseEvent | TouchEvent,
    info: PanInfo,
  ) {
    const { x: dx } = info.offset;
    const { x: vx } = info.velocity;
    dragged.current = Math.abs(dx) > 8;
    if (dx > SWIPE_DISTANCE || (dx > 0 && vx > SWIPE_VELOCITY)) {
      onSwipe("right");
      return;
    }
    if (dx < -SWIPE_DISTANCE || (dx < 0 && vx < -SWIPE_VELOCITY)) {
      onSwipe("left");
      return;
    }
    animate(
      x,
      0,
      reduceMotion
        ? { duration: 0 }
        : { type: "spring", stiffness: 420, damping: 32 },
    );
  }

  // One thing of the collection opened as its full card («Відкрити»); null = none.
  const [opened, setOpened] = useState<FeedCard | null>(null);
  /** True (and reset) right after a drag: the pointer up of a swipe opens nothing. */
  const notAClick = () => {
    if (!dragged.current) return false;
    dragged.current = false;
    return true;
  };
  const title = rt.collections[theme] ?? rt.collectionKicker;
  return (
    <motion.div
      className={styles.swipeCard}
      style={{ x, rotate }}
      drag={exit === null ? "x" : false}
      dragMomentum={false}
      onDragStart={() => {
        dragged.current = true;
      }}
      onDragEnd={handleDragEnd}
    >
      <CollectionFace
        title={title}
        items={items}
        onOpen={() => {
          // A drag is not a click.
          if (notAClick()) return;
          onOpen();
        }}
        onOpenItem={(item) => {
          if (notAClick()) return;
          setOpened(item);
        }}
        tryOn={<TryOnOutfitButton items={items} />}
      />
      <ProductModal product={opened} onClose={() => setOpened(null)} />
    </motion.div>
  );
}

/**
 * Hook-free markup of the card's face (rendered by tests without a DOM): a click on a photo
 * opens that thing's card, «Переглянути добірку» opens all of them together.
 */
export function CollectionFace({
  title,
  items,
  onOpen,
  onOpenItem,
  tryOn = null,
}: {
  title: string;
  items: readonly FeedCard[];
  onOpen: () => void;
  onOpenItem?: (item: FeedCard) => void;
  /** «Приміряти образ» (FULLA+), next to «Переглянути добірку». */
  tryOn?: ReactNode;
}) {
  return (
    <div className={styles.collection}>
      <p className={styles.collectionKicker}>{rt.collectionKicker}</p>
      <h2 className={styles.collectionTitle}>{title}</h2>
      <p className={styles.collectionCount}>
        {rt.collectionCount(items.length)}
      </p>
      <ul className={styles.collectionGrid}>
        {items.map((item) => (
          <li key={item.id} className={styles.collectionItem}>
            <button
              type="button"
              className={styles.collectionItemButton}
              onClick={() => (onOpenItem ?? (() => onOpen()))(item)}
              aria-label={rt.collectionOpenItem(item.name, item.brandName)}
            >
              <img
                className={styles.collectionPhoto}
                src={item.photoUrl}
                alt=""
                draggable={false}
                decoding="async"
              />
              <SaleBadge card={item} size="small" />
              <span className={styles.collectionItemCaption}>
                <span className={styles.collectionItemBrand}>
                  {item.brandName}
                </span>
                {/* A brand's sale: red with the old price struck through. */}
                <SalePrice
                  card={item}
                  tag="span"
                  className={styles.collectionItemPrice}
                  format={rt.collectionPrice}
                  showEnd={false}
                />
              </span>
            </button>
          </li>
        ))}
      </ul>
      <div className={styles.collectionActions}>
        <button
          type="button"
          className={styles.collectionOpen}
          onClick={onOpen}
          aria-label={`${rt.collectionOpen}: ${title}`}
        >
          {rt.collectionOpen}
        </button>
        {tryOn}
      </div>
    </div>
  );
}

/** The collection opened: its products as the shared tiles; a tile opens the full card. */
export function CollectionDialog({
  theme,
  items,
  favoritesLimit,
  onClose,
}: {
  theme: string;
  items: readonly FeedCard[];
  favoritesLimit: number;
  onClose: () => void;
}) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const favorites = useProductList(favoriteList);
  const [opened, setOpened] = useState<FeedCard | null>(null);
  useEffect(() => {
    const dialog = dialogRef.current;
    if (dialog === null || dialog.open) return;
    if (typeof dialog.showModal === "function") dialog.showModal();
  }, []);
  const title = rt.collections[theme] ?? rt.collectionKicker;
  return (
    <dialog
      ref={dialogRef}
      className={styles.collectionDialog}
      aria-label={title}
      onCancel={(event) => {
        event.preventDefault();
        onClose();
      }}
      // A click on the dimmed backdrop (the dialog itself, outside its content) closes it too.
      onClick={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <div className={styles.collectionDialogHead}>
        <h2 className={styles.collectionTitle}>{title}</h2>
        <button
          type="button"
          className={styles.collectionClose}
          aria-label={rt.collectionClose}
          onClick={onClose}
        >
          <CloseIcon />
        </button>
      </div>
      <div className={styles.collectionTiles}>
        {items.map((item) => (
          <CatalogTileView
            key={item.id}
            card={item}
            isFavorite={favorites.some((saved) => saved.id === item.id)}
            onOpen={setOpened}
            onLike={() => likeFromCatalog(item, favoritesLimit)}
          />
        ))}
      </div>
      <ProductModal product={opened} onClose={() => setOpened(null)} />
    </dialog>
  );
}
