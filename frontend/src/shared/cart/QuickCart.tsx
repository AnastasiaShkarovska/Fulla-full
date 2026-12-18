import {
  useCallback,
  useEffect,
  useId,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { useQueryClient } from "@tanstack/react-query";
import { Link } from "react-router";
import type { FeedCard, ProductVariant } from "../../api/types";
import { ApiError } from "../../api/client";
import { useCheckoutEnabled } from "../appConfig";
import { CheckIcon } from "../icons";
import { cartTexts as t, errorText } from "../messages";
import { openModal } from "../modalControl";
import { useAddToCart, getProductVariants } from "./cartApi";
import { SizePickerView, type SizePickerState } from "./AddToCart";
import styles from "./QuickCart.module.css";

/** How long the note over the feed stays (ms). */
export const QUICK_NOTE_MS = 3500;

export type QuickNote =
  | { kind: "added"; name: string }
  | { kind: "brandOnly" }
  | { kind: "soldOut" }
  | { kind: "error"; text: string };

const CLOSED: SizePickerState = { open: false, pendingId: null, error: null };

/**
 * What a double tap on a feed card does with its sizes (pure, the tests call it):
 * - checkout off, or a card sold only on the brand's site: «можна купити на сайті бренду»;
 * - the brand has not set up payments (ADR-0033): «Бренд ще не налаштував оплату»;
 * - no size in stock: «немає в наявності»;
 * - one size in stock (or «one size»): added at once;
 * - several: the size window opens.
 */
export function quickCartStep(
  checkout: boolean,
  data: {
    purchasable: boolean;
    variants: readonly ProductVariant[];
    paymentReady?: boolean;
  } | null,
):
  | { kind: "brandOnly" }
  | { kind: "paymentNotReady" }
  | { kind: "soldOut" }
  | { kind: "add"; variantId: string }
  | { kind: "pick" } {
  if (!checkout || data === null || !data.purchasable) {
    return { kind: "brandOnly" };
  }
  if (data.paymentReady === false) return { kind: "paymentNotReady" };
  const available = data.variants.filter((variant) => variant.available);
  if (available.length === 0) return { kind: "soldOut" };
  if (available.length === 1)
    return { kind: "add", variantId: available[0]!.id };
  return { kind: "pick" };
}

function addErrorText(error: unknown): string {
  return error instanceof ApiError
    ? errorText(error.code)
    : errorText("SERVICE_UNAVAILABLE");
}

/**
 * «Подвійний тап — у кошик» of the swipe feed: `start(card)` adds it (or asks the size), `view`
 * is the size window and the short note («✓ Додано в кошик · Перейти до кошика»).
 */
export function useQuickCart(): {
  start: (card: FeedCard) => void;
  view: ReactNode;
} {
  const client = useQueryClient();
  const checkout = useCheckoutEnabled();
  const add = useAddToCart();
  const [note, setNote] = useState<QuickNote | null>(null);
  const [picking, setPicking] = useState<{
    card: FeedCard;
    variants: readonly ProductVariant[];
  } | null>(null);
  const [picker, setPicker] = useState<SizePickerState>(CLOSED);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const show = useCallback((next: QuickNote) => {
    if (timer.current !== null) clearTimeout(timer.current);
    setNote(next);
    timer.current = setTimeout(() => setNote(null), QUICK_NOTE_MS);
  }, []);
  useEffect(
    () => () => {
      if (timer.current !== null) clearTimeout(timer.current);
    },
    [],
  );

  const addVariant = useCallback(
    (card: FeedCard, variantId: string, inPicker: boolean) => {
      if (inPicker)
        setPicker({ open: true, pendingId: variantId, error: null });
      add.mutate(
        { variantId },
        {
          onSuccess: () => {
            setPicking(null);
            setPicker(CLOSED);
            show({ kind: "added", name: card.name });
          },
          onError: (error) => {
            if (inPicker) {
              setPicker({
                open: true,
                pendingId: null,
                error: addErrorText(error),
              });
            } else {
              show({ kind: "error", text: addErrorText(error) });
            }
          },
        },
      );
    },
    [add, show],
  );

  const start = useCallback(
    (card: FeedCard) => {
      const run = async () => {
        let data = null;
        if (checkout) {
          try {
            data = await client.fetchQuery({
              queryKey: ["variants", card.id],
              queryFn: () => getProductVariants(card.id),
              staleTime: 30_000,
            });
          } catch {
            data = null;
          }
        }
        const step = quickCartStep(checkout, data);
        if (step.kind === "brandOnly" || step.kind === "soldOut") {
          show({ kind: step.kind });
        } else if (step.kind === "paymentNotReady") {
          show({ kind: "error", text: t.paymentNotReady });
        } else if (step.kind === "add") {
          addVariant(card, step.variantId, false);
        } else if (data !== null) {
          setPicking({ card, variants: data.variants });
          setPicker({ open: true, pendingId: null, error: null });
        }
      };
      void run();
    },
    [checkout, client, addVariant, show],
  );

  const view = (
    <>
      {picking !== null && picker.open && (
        <QuickSizePicker
          picker={picker}
          variants={picking.variants}
          onPick={(variantId) => addVariant(picking.card, variantId, true)}
          onClose={() => {
            setPicking(null);
            setPicker(CLOSED);
          }}
        />
      )}
      {note !== null && <QuickNoteView note={note} />}
    </>
  );
  return { start, view };
}

function QuickSizePicker({
  picker,
  variants,
  onPick,
  onClose,
}: {
  picker: SizePickerState;
  variants: readonly ProductVariant[];
  onPick: (variantId: string) => void;
  onClose: () => void;
}) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const firstRef = useRef<HTMLButtonElement>(null);
  const titleId = useId();
  useEffect(() => {
    const dialog = dialogRef.current;
    if (dialog === null) return;
    const opener =
      document.activeElement instanceof HTMLElement
        ? document.activeElement
        : null;
    return openModal(dialog, opener, firstRef.current);
  }, []);
  return (
    <SizePickerView
      picker={picker}
      variants={variants}
      titleId={titleId}
      onPick={onPick}
      onClose={onClose}
      dialogRef={dialogRef}
      firstRef={firstRef}
    />
  );
}

/** The short note at the bottom of the screen. */
export function QuickNoteView({ note }: { note: QuickNote }) {
  return (
    <p
      className={styles.note}
      role="status"
      aria-live="polite"
      data-kind={note.kind}
    >
      {note.kind === "added" && (
        <>
          <CheckIcon className={styles.icon} aria-hidden="true" />
          <span>{t.quickAdded}</span>
          <Link to="/cart" className={styles.link}>
            {t.goToCart}
          </Link>
        </>
      )}
      {note.kind === "brandOnly" && <span>{t.quickBrandOnly}</span>}
      {note.kind === "soldOut" && <span>{t.quickSoldOut}</span>}
      {note.kind === "error" && <span>{note.text}</span>}
    </p>
  );
}
