import { useEffect, useId, useRef, type Ref } from "react";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import { CloseIcon } from "../icons";
import { withUtm } from "../links";
import { savedProductsTexts as t } from "../messages.uk";
import { handleCancelEvent, lockPageScroll } from "../modalControl";
import { ProductCard, type CardHeart } from "../ProductCard/ProductCard";
import type { DetailedProduct } from "../productLists";
import styles from "./ProductModal.module.css";
import { PurchaseNote } from "../PurchaseNote/PurchaseNote";
import { AddToCart } from "../cart/AddToCart";

interface ProductModalProps {
  /** The product to show; null keeps the modal closed. */
  product: DetailedProduct | null;
  /** The «×», Esc and a click on the dimmed page. */
  onClose: () => void;
  /**
   * ♥ on the card (both sides): the same state and the same action as on the tile it was
   * opened from (the catalogue: like; «Вподобане»: ask to remove).
   */
  heart?: CardHeart;
}

type ProductModalViewProps = ProductModalProps & {
  titleId: string;
  reduceMotion: boolean;
  dialogRef?: Ref<HTMLDialogElement>;
  closeRef?: Ref<HTMLButtonElement>;
  /** Called when the closing animation has ended. */
  onExitComplete?: () => void;
};

/**
 * The markup of the modal, without hooks. Exported for the tests, which read its element
 * tree in node (there is no DOM test library in the project). Use ProductModal.
 */
export function ProductModalView({
  product,
  onClose,
  heart,
  titleId,
  reduceMotion,
  dialogRef,
  closeRef,
  onExitComplete,
}: ProductModalViewProps) {
  const href = product !== null ? withUtm(product.productUrl) : null;
  const duration = reduceMotion ? 0 : 0.22;
  // An element, not a component, so the tests can find it in the element tree.
  const closeButton = (
    <button
      ref={closeRef}
      type="button"
      className={styles.close}
      aria-label={t.closeCard}
      title={t.closeCard}
      onClick={onClose}
    >
      <CloseIcon />
    </button>
  );

  return (
    <dialog
      ref={dialogRef}
      className={styles.dialog}
      role="dialog"
      aria-modal="true"
      aria-labelledby={titleId}
      onCancel={(event) => handleCancelEvent(event, onClose)}
    >
      <AnimatePresence onExitComplete={onExitComplete}>
        {product !== null && (
          <motion.div
            key="backdrop"
            className={styles.backdrop}
            onClick={onClose}
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration }}
          />
        )}
        {product !== null && (
          <motion.div
            key="panel"
            className={styles.panel}
            initial={reduceMotion ? false : { opacity: 0, scale: 0.96, y: 12 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={reduceMotion ? { opacity: 0 } : { opacity: 0, scale: 0.96 }}
            transition={{ duration, ease: "easeOut" }}
          >
            {closeButton}
            <div className={styles.cardBox}>
              {/* ♥ and «Перейти на сайт бренду» are on the card itself, as everywhere. */}
              {/* A click anywhere on the card (not its buttons and links) flips it. */}
              <ProductCard
                card={product}
                titleId={titleId}
                heart={heart}
                flipOnClick
              />
            </div>
            {/* ADR-0029: «В кошик» under the card; nothing while checkout is off. */}
            {product !== null && (
              <AddToCart productId={product.id} tone="onDark" />
            )}
            {href !== null && <PurchaseNote variant="short" tone="onDark" />}
          </motion.div>
        )}
      </AnimatePresence>
    </dialog>
  );
}

/**
 * The full product card over the catalogue and «Вподобане» — the same ProductCard as in the
 * feed, with ♥, the flip, all the details and «Перейти на сайт бренду» — and, under it, the
 * note that FULLA does not sell. A native modal <dialog>: focus stays
 * inside and starts on «×», Esc closes it, the page behind is dimmed, blurred and does not
 * scroll. After the closing animation the focus goes back to the card that opened it.
 */
export function ProductModal(props: ProductModalProps) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const closeRef = useRef<HTMLButtonElement>(null);
  const openerRef = useRef<HTMLElement | null>(null);
  const unlockRef = useRef<(() => void) | null>(null);
  const titleId = useId();
  const reduceMotion = useReducedMotion() ?? false;
  const open = props.product !== null;

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!open || dialog === null) return;
    const active = document.activeElement;
    openerRef.current = active instanceof HTMLElement ? active : null;
    if (!dialog.open) dialog.showModal();
    unlockRef.current ??= lockPageScroll(document.body);
    closeRef.current?.focus();
  }, [open]);

  // Leaving the page with the modal open must not leave the page locked.
  useEffect(
    () => () => {
      unlockRef.current?.();
      unlockRef.current = null;
    },
    [],
  );

  const finishClose = () => {
    const dialog = dialogRef.current;
    if (dialog?.open) dialog.close();
    unlockRef.current?.();
    unlockRef.current = null;
    openerRef.current?.focus();
    openerRef.current = null;
  };

  return (
    <ProductModalView
      {...props}
      titleId={titleId}
      reduceMotion={reduceMotion}
      dialogRef={dialogRef}
      closeRef={closeRef}
      onExitComplete={finishClose}
    />
  );
}
