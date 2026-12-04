import {
  createContext,
  useContext,
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { QueryClientContext } from "@tanstack/react-query";
import { Link } from "react-router";
import type { ProductVariant } from "../../api/types";
import { ApiError } from "../../api/client";
import { useCheckoutEnabled } from "../appConfig";
import { cartTexts as t, errorText } from "../messages.uk";
import { useNoDragStart } from "../ProductCard/parts";
import { useAddToCart, useProductVariants } from "./cartApi";
import { chosenVariant, sizeName, stockNote } from "./cartView";
import styles from "./AddToCart.module.css";

/** How long «Додано в кошик» stays under the button (ms). */
const ADDED_VISIBLE_MS = 4000;

type CartMessage = { kind: "added" } | { kind: "error"; text: string } | null;

/** A card that can be bought on FULLA: its sizes, the chosen one and «В кошик». */
interface CartChoice {
  variants: readonly ProductVariant[];
  selected: ProductVariant | null;
  choose: (variantId: string) => void;
  submit: () => void;
  pending: boolean;
  message: CartMessage;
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
  if (list.length === 0) return null;
  const selected = chosenVariant(list, chosenId);

  return {
    variants: list,
    selected,
    pending: add.isPending,
    message,
    choose: (variantId) => {
      setChosenId(variantId);
      setMessage(null);
    },
    submit: () => {
      if (selected === null) {
        setMessage({ kind: "error", text: t.chooseSize });
        return;
      }
      setMessage(null);
      add.mutate(
        { variantId: selected.id },
        {
          // The cart in the query cache is replaced: the header counter follows.
          onSuccess: () => setMessage({ kind: "added" }),
          onError: (error) =>
            setMessage({
              kind: "error",
              text:
                error instanceof ApiError
                  ? errorText(error.code)
                  : errorText("SERVICE_UNAVAILABLE"),
            }),
        },
      );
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
}: {
  /** Puts the chips into their place (e.g. a «РОЗМІРИ» section of their own). */
  wrap?: (chips: ReactNode) => ReactNode;
  /** Shown instead while there are no chips (e.g. the sizes only to look at). */
  fallback?: ReactNode;
}) {
  const choice = useContext(CartChoiceContext);
  if (choice === null || choice.variants.length < 2) return <>{fallback}</>;
  return wrap(<SizeChips choice={choice} />);
}

function SizeChips({ choice }: { choice: CartChoice }) {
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
        />
      ))}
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
    <button
      ref={ref}
      type="button"
      className={styles.cardAdd}
      data-cart-add=""
      data-no-flip=""
      data-no-swipe=""
      draggable={false}
      disabled={choice.pending}
      onPointerDown={(event) => event.stopPropagation()}
      onClick={(event) => {
        event.stopPropagation();
        choice.submit();
      }}
    >
      {choice.pending ? t.adding : t.addToCartLong}
    </button>
  );
}

/** «Додано в кошик · Перейти до кошика» or «Оберіть розмір», under the button. */
export function CartStatus({ className = "" }: { className?: string }) {
  const choice = useContext(CartChoiceContext);
  if (choice === null) return null;
  return <StatusLine message={choice.message} className={className} />;
}

function StatusLine({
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
        <>
          {t.added} ·{" "}
          <Link
            to="/cart"
            className={styles.link}
            onClick={(event) => event.stopPropagation()}
          >
            {t.goToCart}
          </Link>
        </>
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
  if (choice === null) return null;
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
        type="button"
        className={styles.add}
        onClick={(event) => {
          event.stopPropagation();
          choice.submit();
        }}
        disabled={choice.pending}
      >
        {choice.pending ? t.adding : t.addToCart}
      </button>
      <StatusLine message={choice.message} />
    </div>
  );
}

/**
 * One size button. `compact` (the card's back): a small square with only the size; otherwise
 * the note under it («залишилось 2»…).
 */
function SizeChip({
  variant,
  selected,
  onChoose,
  compact = false,
}: {
  variant: ProductVariant;
  selected: boolean;
  onChoose: () => void;
  compact?: boolean;
}) {
  const note = compact ? null : stockNote(variant);
  return (
    <button
      type="button"
      className={`${styles.chip} ${compact ? styles.compactChip : ""} ${selected ? styles.chipSelected : ""}`}
      aria-pressed={selected}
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
    </button>
  );
}
