import {
  createContext,
  useContext,
  useEffect,
  useId,
  useRef,
  useState,
  type ReactNode,
  type Ref,
  type RefObject,
} from "react";
import { QueryClientContext } from "@tanstack/react-query";
import { Link } from "react-router";
import type {
  ProductSize,
  ProductVariant,
  PublicTailoring,
} from "../../api/types";
import { ApiError } from "../../api/client";
import { useCheckoutEnabled } from "../appConfig";
import { BagIcon, CheckIcon, CloseIcon } from "../icons";
import { cartTexts as t, errorText, productCardTexts } from "../messages";
import { handleCancelEvent, isBackdropClick, openModal } from "../modalControl";
import { useNoDragStart } from "../ProductCard/parts";
import { lowStockQuantity } from "../sizes";
import { TailorTile, TailoringPanel } from "../tailoring/TailoringPanel";
import { useAddToCart, useProductVariants } from "./cartApi";
import { chosenVariant, sizeName, stockNote } from "./cartView";
import styles from "./AddToCart.module.css";

/** How long «Товар додано до кошика» stays under the button (ms). */
export const ADDED_VISIBLE_MS = 4000;

export type CartMessage =
  { kind: "added" } | { kind: "error"; text: string } | null;

/** The size window («ОБЕРІТЬ РОЗМІР»): open, the size being added, the last failure. */
export interface SizePickerState {
  open: boolean;
  /** The size whose «add» request is on its way (a spinner on it, the others disabled). */
  pendingId: string | null;
  /** Under the sizes, in red; the window stays open so another size can be tried. */
  error: string | null;
}

const PICKER_CLOSED: SizePickerState = {
  open: false,
  pendingId: null,
  error: null,
};

/** A card that can be bought on FULLA: its sizes, the chosen one and «В кошик». */
export interface CartChoice {
  variants: readonly ProductVariant[];
  selected: ProductVariant | null;
  choose: (variantId: string) => void;
  /** «Додати в кошик»: adds the chosen size (or the only one) at once, else opens the window. */
  submit: () => void;
  pending: boolean;
  message: CartMessage;
  picker: SizePickerState;
  /** A size in the window: added at once, no confirm button. */
  pick: (variantId: string) => void;
  closePicker: () => void;
  /**
   * ADR-0033: false = the brand takes neither cards nor COD yet; «Додати в кошик» stays,
   * disabled, with «Бренд ще не налаштував оплату» under it.
   */
  paymentReady: boolean;
  /** «Під мої мірки» (api.md §2.8): the card's tailoring while the brand sews it, else null. */
  tailoring: PublicTailoring | null;
  /** The tile «Під мої мірки» is chosen: its panel is open, no size is needed. */
  tailorSelected: boolean;
  /** The panel's id: «Додати в кошик» takes the focus there while the tile is chosen. */
  tailorPanelId?: string;
  /** The panel's own «Додати в кошик» went through. */
  tailorAdded: () => void;
}

/** What a failed «add» says to the buyer. */
function addErrorText(error: unknown): string {
  return error instanceof ApiError
    ? errorText(error.code)
    : errorText("SERVICE_UNAVAILABLE");
}

/**
 * The size choice and «В кошик» of one card (ADR-0029); null while checkout is off, while the
 * sizes load, on an error, and for a card that can't be bought on FULLA.
 */
function useCartChoice(productId: string): CartChoice | null {
  const enabled = useCheckoutEnabled();
  const variants = useProductVariants(productId);
  const add = useAddToCart();
  const [chosenId, setChosenId] = useState<string | null>(null);
  const [message, setMessage] = useState<CartMessage>(null);
  const [picker, setPicker] = useState<SizePickerState>(PICKER_CLOSED);
  const tailorPanelId = useId();

  // «Додано в кошик» is a short confirmation; the header counter keeps the result.
  useEffect(() => {
    if (message?.kind !== "added") return;
    const timer = setTimeout(() => setMessage(null), ADDED_VISIBLE_MS);
    return () => clearTimeout(timer);
  }, [message]);

  if (!enabled || variants.data === undefined || !variants.data.purchasable) {
    return null;
  }
  const list = variants.data.variants;
  const tailoring = variants.data.tailoring ?? null;
  if (list.length === 0 && tailoring === null) return null;
  return cartChoiceOf({
    variants: list,
    chosenId,
    message,
    picker,
    pending: add.isPending,
    mutate: add.mutate,
    setChosenId,
    setMessage,
    setPicker,
    paymentReady: variants.data.paymentReady !== false,
    tailoring,
    tailorPanelId,
  });
}

/** What cartChoiceOf needs: the hook's state, its setters and the «add» mutation. */
export interface CartChoiceDeps {
  variants: readonly ProductVariant[];
  chosenId: string | null;
  message: CartMessage;
  picker: SizePickerState;
  pending: boolean;
  mutate: (
    input: { variantId: string },
    callbacks: { onSuccess: () => void; onError: (error: unknown) => void },
  ) => void;
  setChosenId: (variantId: string) => void;
  setMessage: (message: CartMessage) => void;
  setPicker: (picker: SizePickerState) => void;
  /** Default true (an older backend says nothing about it). */
  paymentReady?: boolean;
  tailoring?: PublicTailoring | null;
  tailorPanelId?: string;
}

/**
 * The rules of «Додати в кошик», without hooks (the tests call it with fakes):
 * - a size chosen on the card, or the only size: added at once;
 * - else the size window opens; a size there is added at once (a spinner on it meanwhile);
 *   success closes the window, a failure keeps it open with the error under the sizes;
 * - a success shows «✓ Товар додано до кошика · Перейти до кошика» under the button.
 */
export function cartChoiceOf({
  variants,
  chosenId,
  message,
  picker,
  pending,
  mutate,
  setChosenId,
  setMessage,
  setPicker,
  paymentReady = true,
  tailoring = null,
  tailorPanelId,
}: CartChoiceDeps): CartChoice {
  const tailorSelected = tailoring !== null && chosenId === tailoring.variantId;
  // «Під мої мірки» is not a size: with it chosen no size is.
  const selected = tailorSelected ? null : chosenVariant(variants, chosenId);
  return {
    variants,
    selected,
    pending,
    message,
    picker,
    paymentReady,
    tailoring,
    tailorSelected,
    tailorPanelId,
    tailorAdded: () => setMessage({ kind: "added" }),
    choose: (variantId) => {
      setChosenId(variantId);
      setMessage(null);
    },
    submit: () => {
      if (!paymentReady) return;
      setMessage(null);
      // «Під мої мірки» chosen: the measurements are asked in its panel, not in the window.
      if (tailorSelected) {
        if (tailorPanelId !== undefined && typeof document !== "undefined") {
          document
            .getElementById(tailorPanelId)
            ?.querySelector<HTMLInputElement>("input")
            ?.focus();
        }
        return;
      }
      // Only «Під мої мірки» (no ready sizes): the button opens its panel.
      if (variants.length === 0 && tailoring !== null) {
        setChosenId(tailoring.variantId);
        return;
      }
      // No size chosen on the card (and more than one to choose from): the window asks.
      if (selected === null) {
        setPicker({ ...PICKER_CLOSED, open: true });
        return;
      }
      mutate(
        { variantId: selected.id },
        {
          // The cart in the query cache is replaced: the header counter follows.
          onSuccess: () => setMessage({ kind: "added" }),
          onError: (error) =>
            setMessage({ kind: "error", text: addErrorText(error) }),
        },
      );
    },
    pick: (variantId) => {
      if (pending || !paymentReady) return;
      setPicker({ open: true, pendingId: variantId, error: null });
      mutate(
        { variantId },
        {
          onSuccess: () => {
            // The card shows the size that went into the cart.
            setChosenId(variantId);
            setPicker(PICKER_CLOSED);
            setMessage({ kind: "added" });
          },
          onError: (error) =>
            setPicker({
              open: true,
              pendingId: null,
              error: addErrorText(error),
            }),
        },
      );
    },
    closePicker: () => {
      if (!pending) setPicker(PICKER_CLOSED);
    },
  };
}

const CartChoiceContext = createContext<CartChoice | null>(null);

/**
 * Shares one card's size choice between the parts of its back: the sizes (CartSizeChoice, in
 * «РОЗМІРИ»), the button (CartAddButton, at the bottom) and the confirmation (CartStatus).
 * Outside the app's QueryClientProvider (static renders of the card) there is no cart.
 */
export function CartChoiceProvider({
  productId,
  children,
}: {
  productId: string;
  children: ReactNode;
}) {
  if (useContext(QueryClientContext) === undefined) return <>{children}</>;
  return (
    <CartChoiceProviderInner productId={productId}>
      {children}
    </CartChoiceProviderInner>
  );
}

function CartChoiceProviderInner({
  productId,
  children,
}: {
  productId: string;
  children: ReactNode;
}) {
  const choice = useCartChoice(productId);
  return (
    <CartChoiceContext.Provider value={choice}>
      {children}
    </CartChoiceContext.Provider>
  );
}

/**
 * The size chips of a card with more than one size: the chosen one is what «Додати в кошик»
 * adds; sold-out sizes are disabled (grey, struck through). Only the size, no note under it.
 * `fallback` (or nothing) while the card can't be bought on FULLA.
 */
export function CartSizeChoice({
  wrap = (chips) => chips,
  fallback = null,
  sizes,
}: {
  /** The card's sizes: a size with 1–2 items left gets the same badge as on the front. */
  sizes?: readonly ProductSize[];
  /** Puts the chips into their place (e.g. a «РОЗМІРИ» section of their own). */
  wrap?: (chips: ReactNode) => ReactNode;
  /** Shown instead while there are no chips (e.g. the sizes only to look at). */
  fallback?: ReactNode;
}) {
  const choice = useContext(CartChoiceContext);
  // With «Під мої мірки» the row is there even for one size (or none): the tile is its last.
  if (
    choice === null ||
    (choice.variants.length < 2 && choice.tailoring === null)
  ) {
    return <>{fallback}</>;
  }
  return wrap(
    <>
      <SizeChips choice={choice} sizes={sizes} />
      {choice.tailoring !== null && choice.tailorSelected && (
        <TailoringPanel
          tailoring={choice.tailoring}
          panelId={choice.tailorPanelId ?? "tailor-panel"}
          onClose={() => choice.choose("")}
          onAdded={choice.tailorAdded}
        />
      )}
    </>,
  );
}

function SizeChips({
  choice,
  sizes,
}: {
  choice: CartChoice;
  sizes?: readonly ProductSize[];
}) {
  const ref = useRef<HTMLDivElement>(null);
  // Pressing a chip never starts a swipe of the feed's card.
  useNoDragStart(ref, choice.variants.length);
  return (
    <div
      ref={ref}
      role="group"
      aria-label={t.size}
      className={`${styles.sizes} ${styles.compactSizes}`}
      data-no-flip=""
      data-no-swipe=""
      onClick={(event) => event.stopPropagation()}
      onPointerDown={(event) => event.stopPropagation()}
    >
      {choice.variants.map((variant) => (
        <SizeChip
          key={variant.id}
          variant={variant}
          selected={variant.id === choice.selected?.id}
          onChoose={() => choice.choose(variant.id)}
          compact
          lowStock={chipLowStock(variant, sizes)}
        />
      ))}
      {choice.tailoring !== null && (
        <TailorTile
          selected={choice.tailorSelected}
          onChoose={() =>
            choice.choose(
              choice.tailorSelected ? "" : (choice.tailoring?.variantId ?? ""),
            )
          }
          compact
        />
      )}
    </div>
  );
}

/**
 * «Додати в кошик» at the bottom of the card's back: a black pill, about half the card wide.
 * Without checkout, or for a card that can't be bought on FULLA, the `fallback` («Перейти на
 * сайт бренду») takes its place, so the product can always be bought. Its click neither flips
 * nor swipes the card.
 */
export function CartAddButton({ fallback }: { fallback: ReactNode }) {
  const choice = useContext(CartChoiceContext);
  const ref = useRef<HTMLButtonElement>(null);
  useNoDragStart(ref, choice !== null);
  if (choice === null) return <>{fallback}</>;
  return (
    <>
      <button
        ref={ref}
        type="button"
        className={styles.cardAdd}
        data-cart-add=""
        data-no-flip=""
        data-no-swipe=""
        draggable={false}
        aria-haspopup={
          choice.selected === null && choice.paymentReady ? "dialog" : undefined
        }
        title={choice.paymentReady ? undefined : t.paymentNotReady}
        disabled={
          !choice.paymentReady || (choice.pending && !choice.picker.open)
        }
        data-payment-ready={choice.paymentReady}
        onPointerDown={(event) => event.stopPropagation()}
        onClick={(event) => {
          event.stopPropagation();
          choice.submit();
        }}
      >
        <BagIcon className={styles.cardAddIcon} aria-hidden="true" />
        {choice.pending && !choice.picker.open ? t.adding : t.addToCartLong}
      </button>
      <SizePicker choice={choice} opener={ref} />
    </>
  );
}

/**
 * «ОБЕРІТЬ РОЗМІР»: the native modal <dialog> (focus kept inside, Esc, the dimmed backdrop),
 * in the top layer, so the card's transforms around it don't matter. The focus starts on the
 * first size in stock and goes back to «Додати в кошик» when it closes. A bottom sheet on a
 * phone (AddToCart.module.css).
 */
function SizePicker({
  choice,
  opener,
}: {
  choice: CartChoice;
  opener: RefObject<HTMLButtonElement | null>;
}) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const firstRef = useRef<HTMLButtonElement>(null);
  const titleId = useId();
  const { open } = choice.picker;
  // A press inside never starts a swipe of the feed's card (the window is inside it in the DOM).
  useNoDragStart(dialogRef, open);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!open || dialog === null) return;
    return openModal(dialog, opener.current, firstRef.current);
  }, [open, opener]);

  // Only while open: the card's markup stays the same as without the window.
  if (!open) return null;
  return (
    <SizePickerView
      picker={choice.picker}
      variants={choice.variants}
      titleId={titleId}
      onPick={choice.pick}
      onClose={choice.closePicker}
      dialogRef={dialogRef}
      firstRef={firstRef}
    />
  );
}

/** The size window's markup, without hooks (the tests read its element tree in node). */
export function SizePickerView({
  picker,
  variants,
  titleId,
  onPick,
  onClose,
  dialogRef,
  firstRef,
}: {
  picker: SizePickerState;
  variants: readonly ProductVariant[];
  titleId: string;
  onPick: (variantId: string) => void;
  onClose: () => void;
  dialogRef?: Ref<HTMLDialogElement>;
  firstRef?: Ref<HTMLButtonElement>;
}) {
  const firstAvailable = variants.find((variant) => variant.available);
  const busy = picker.pendingId !== null;
  return (
    <dialog
      ref={dialogRef}
      className={styles.picker}
      role="dialog"
      aria-modal="true"
      aria-labelledby={titleId}
      data-no-flip=""
      data-no-swipe=""
      onCancel={(event) => {
        // React bubbles `cancel` up its tree: Esc here must not also close ProductModal.
        event.stopPropagation();
        handleCancelEvent(event, onClose);
      }}
      onPointerDown={(event) => event.stopPropagation()}
      onKeyDown={(event) => event.stopPropagation()}
      onClick={(event) => {
        // Never flips the card or opens the product behind.
        event.stopPropagation();
        if (isBackdropClick(event)) onClose();
      }}
    >
      <div className={styles.pickerContent}>
        <div className={styles.pickerHead}>
          <h2 id={titleId} className={styles.pickerTitle}>
            {t.chooseSize}
          </h2>
          <button
            type="button"
            className={styles.pickerClose}
            aria-label={t.closeSizePicker}
            onClick={onClose}
          >
            <CloseIcon />
          </button>
        </div>
        <ul className={styles.pickerSizes} aria-label={t.size}>
          {variants.map((variant) => {
            const adding = picker.pendingId === variant.id;
            const left =
              variant.available &&
              variant.stock !== undefined &&
              variant.stock <= 3
                ? t.leftCount(variant.stock)
                : null;
            return (
              <li key={variant.id} className={styles.pickerItem}>
                <button
                  ref={variant === firstAvailable ? firstRef : undefined}
                  type="button"
                  className={styles.pickerSize}
                  data-available={variant.available}
                  disabled={!variant.available || (busy && !adding)}
                  aria-busy={adding || undefined}
                  onClick={() => {
                    if (!busy) onPick(variant.id);
                  }}
                >
                  {adding ? (
                    <span className={styles.spinner} aria-hidden="true" />
                  ) : (
                    sizeName(variant.size)
                  )}
                  {adding && (
                    <span className={styles.visuallyHidden}>
                      {sizeName(variant.size)}, {t.adding}
                    </span>
                  )}
                </button>
                {left !== null && (
                  <span className={styles.pickerLeft}>{left}</span>
                )}
              </li>
            );
          })}
        </ul>
        {picker.error !== null && (
          <p className={styles.pickerError} role="alert">
            {picker.error}
          </p>
        )}
      </div>
    </dialog>
  );
}

/** «✓ Товар додано до кошика · Перейти до кошика» (green) or an error, under the button. */
export function CartStatus({ className = "" }: { className?: string }) {
  const choice = useContext(CartChoiceContext);
  if (choice === null) return null;
  return (
    <StatusLine
      message={
        choice.paymentReady
          ? choice.message
          : { kind: "error", text: t.paymentNotReady }
      }
      className={className}
    />
  );
}

export function StatusLine({
  message,
  className = "",
}: {
  message: CartMessage;
  className?: string;
}) {
  return (
    <p
      className={`${styles.message} ${className}`}
      role="status"
      aria-live="polite"
      data-no-flip=""
    >
      {message?.kind === "added" && (
        <span className={styles.added}>
          <CheckIcon className={styles.addedIcon} aria-hidden="true" />
          {t.added} ·{" "}
          <Link
            to="/cart"
            className={styles.link}
            onClick={(event) => event.stopPropagation()}
          >
            {t.goToCart}
          </Link>
        </span>
      )}
      {message?.kind === "error" && (
        <span className={styles.error}>{message.text}</span>
      )}
    </p>
  );
}

interface AddToCartProps {
  productId: string;
  /** "onDark": on a dark background. */
  tone?: "light" | "onDark";
}

/**
 * «В кошик» with the size choice in one box (ADR-0029). Renders nothing while checkout is off and
 * for a card that can't be bought on FULLA (then «Перейти на сайт бренду» stays the way to buy).
 * Clicks stay inside: they never flip or swipe the card around it. The card's back uses the
 * parts above instead (CartChoiceProvider).
 */
export function AddToCart(props: AddToCartProps) {
  // Outside the app's QueryClientProvider (static renders of the card) there is no cart.
  if (useContext(QueryClientContext) === undefined) return null;
  return <AddToCartInner {...props} />;
}

function AddToCartInner({ productId, tone = "light" }: AddToCartProps) {
  const choice = useCartChoice(productId);
  const addRef = useRef<HTMLButtonElement>(null);
  // This box knows only sizes; a card made only to measure is bought from its back.
  if (choice === null || choice.variants.length === 0) return null;
  const list = choice.variants;

  return (
    <div
      className={`${styles.box} ${tone === "onDark" ? styles.onDark : ""}`}
      onClick={(event) => event.stopPropagation()}
      onPointerDown={(event) => event.stopPropagation()}
    >
      {list.length > 1 ? (
        <div role="group" aria-label={t.size} className={styles.sizes}>
          {list.map((variant) => (
            <SizeChip
              key={variant.id}
              variant={variant}
              selected={variant.id === choice.selected?.id}
              onChoose={() => choice.choose(variant.id)}
            />
          ))}
        </div>
      ) : (
        <p className={styles.single}>
          {t.sizeLabel(sizeName(list[0]!.size))}
          {stockNote(list[0]!) !== null && ` · ${stockNote(list[0]!)}`}
        </p>
      )}
      <button
        ref={addRef}
        type="button"
        className={styles.add}
        aria-haspopup={
          choice.selected === null && choice.paymentReady ? "dialog" : undefined
        }
        onClick={(event) => {
          event.stopPropagation();
          choice.submit();
        }}
        disabled={
          !choice.paymentReady || (choice.pending && !choice.picker.open)
        }
        data-payment-ready={choice.paymentReady}
      >
        {choice.pending && !choice.picker.open ? t.adding : t.addToCart}
      </button>
      <SizePicker choice={choice} opener={addRef} />
      <StatusLine
        message={
          choice.paymentReady
            ? choice.message
            : { kind: "error", text: t.paymentNotReady }
        }
      />
    </div>
  );
}

/**
 * One size button. `compact` (the card's back): a small square with only the size; otherwise
 * the note under it («залишилось 2»…).
 */
/**
 * The badge of a chip on the card's back: 1–2 items left, from the card's own size (the front's
 * badge), else from the variant's stock; null for none or a sold-out size.
 */
export function chipLowStock(
  variant: ProductVariant,
  sizes: readonly ProductSize[] | undefined,
): number | null {
  if (!variant.available) return null;
  const label = sizeName(variant.size);
  const own = sizes?.find(
    (size) => size.label === variant.size || size.label === label,
  );
  if (own !== undefined) return lowStockQuantity(own);
  const { stock } = variant;
  return stock !== undefined && stock >= 1 && stock <= 2 ? stock : null;
}

function SizeChip({
  variant,
  selected,
  onChoose,
  compact = false,
  lowStock = null,
}: {
  variant: ProductVariant;
  selected: boolean;
  onChoose: () => void;
  compact?: boolean;
  lowStock?: number | null;
}) {
  const note = compact ? null : stockNote(variant);
  return (
    <button
      type="button"
      className={`${styles.chip} ${compact ? styles.compactChip : ""} ${selected ? styles.chipSelected : ""}`}
      aria-pressed={selected}
      aria-label={
        lowStock === null
          ? undefined
          : productCardTexts.lowStockSizeLabel(sizeName(variant.size), lowStock)
      }
      disabled={!variant.available}
      title={
        !compact && variant.stock === undefined ? t.onOrderHint : undefined
      }
      onClick={(event) => {
        event.stopPropagation();
        onChoose();
      }}
    >
      <span>{sizeName(variant.size)}</span>
      {note !== null && <span className={styles.chipNote}>{note}</span>}
      {lowStock !== null && (
        <span className={styles.chipBadge} aria-hidden="true">
          {lowStock}
        </span>
      )}
    </button>
  );
}
