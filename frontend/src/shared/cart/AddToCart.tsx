import { useContext, useState, type MouseEvent } from "react";
import { QueryClientContext } from "@tanstack/react-query";
import { Link } from "react-router";
import type { ProductVariant } from "../../api/types";
import { ApiError } from "../../api/client";
import { useCheckoutEnabled } from "../appConfig";
import { cartTexts as t, errorText } from "../messages.uk";
import { useAddToCart, useProductVariants } from "./cartApi";
import { chosenVariant, sizeName, stockNote } from "./cartView";
import styles from "./AddToCart.module.css";

interface AddToCartProps {
  productId: string;
  /** "onDark": under the card in the product window. */
  tone?: "light" | "onDark";
}

/**
 * «В кошик» with the size choice (ADR-0029). Renders nothing while checkout is off and for a
 * card that can't be bought on FULLA (then «Перейти на сайт бренду» stays the way to buy).
 * Clicks stay inside: they never flip or swipe the card around it.
 */
export function AddToCart(props: AddToCartProps) {
  // Outside the app's QueryClientProvider (static renders of the card) there is no cart.
  if (useContext(QueryClientContext) === undefined) return null;
  return <AddToCartInner {...props} />;
}

function AddToCartInner({ productId, tone = "light" }: AddToCartProps) {
  const enabled = useCheckoutEnabled();
  const variants = useProductVariants(productId);
  const add = useAddToCart();
  const [chosenId, setChosenId] = useState<string | null>(null);
  const [message, setMessage] = useState<
    { kind: "added" } | { kind: "error"; text: string } | null
  >(null);

  if (!enabled || variants.data === undefined || !variants.data.purchasable) {
    return null;
  }
  const list = variants.data.variants;
  if (list.length === 0) return null;
  const selected = chosenVariant(list, chosenId);

  const submit = (event: MouseEvent) => {
    event.stopPropagation();
    if (selected === null) {
      setMessage({ kind: "error", text: t.chooseSize });
      return;
    }
    setMessage(null);
    add.mutate(
      { variantId: selected.id },
      {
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
  };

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
              selected={variant.id === selected?.id}
              onChoose={() => {
                setChosenId(variant.id);
                setMessage(null);
              }}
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
        onClick={submit}
        disabled={add.isPending}
      >
        {add.isPending ? t.adding : t.addToCart}
      </button>
      <p className={styles.message} role="status" aria-live="polite">
        {message?.kind === "added" && (
          <>
            {t.added} ·{" "}
            <Link to="/cart" className={styles.link}>
              {t.goToCart}
            </Link>
          </>
        )}
        {message?.kind === "error" && (
          <span className={styles.error}>{message.text}</span>
        )}
      </p>
    </div>
  );
}

function SizeChip({
  variant,
  selected,
  onChoose,
}: {
  variant: ProductVariant;
  selected: boolean;
  onChoose: () => void;
}) {
  const note = stockNote(variant);
  return (
    <button
      type="button"
      className={`${styles.chip} ${selected ? styles.chipSelected : ""}`}
      aria-pressed={selected}
      disabled={!variant.available}
      title={variant.stock === undefined ? t.onOrderHint : undefined}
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
