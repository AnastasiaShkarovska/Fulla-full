import {
  useEffect,
  useMemo,
  useRef,
  useState,
  type KeyboardEvent,
  type RefObject,
} from "react";
import { Link, useLocation, useNavigate, useSearchParams } from "react-router";
import type { Cart, CartLine, FeedCard } from "../../api/types";
import { ApiError } from "../../api/client";
import { useAppConfig } from "../../shared/appConfig";
import {
  useCart,
  useCartLineError,
  useRemoveCartItem,
  useSetCartQuantity,
} from "../../shared/cart/cartApi";
import {
  maxQuantity,
  sizeName,
  stockLimitNote,
} from "../../shared/cart/cartView";
import styles from "../../shared/cart/shop.module.css";
import css from "./CartPage.module.css";
import { useDocumentTitle } from "../../shared/documentTitle";
import {
  cartTexts as t,
  errorText,
  savedProductsTexts,
} from "../../shared/messages.uk";
import { NotFoundPage } from "../../shared/NotFoundPage";
import { formatPrice } from "../../shared/price";
import { ChevronLeftIcon, CloseIcon } from "../../shared/icons";
import { RESULTS_SCROLL_STATE } from "../../shared/resultsScroll";
import { useFeed } from "../../shared/feedQuery";
import { withUtm } from "../../shared/links";
import { ProductModal } from "../../shared/SavedProducts/ProductModal";
import {
  closeAction,
  productOfUrl,
  withProduct,
  type ProductModalState,
} from "../catalog/productParam";

/**
 * /cart (ADR-0029): the lines grouped by brand (each brand sends its own parcel), quantity,
 * removal, the subtotal of each brand and the total, «Оформити замовлення». The photo and the
 * name of a line open the product card, as in the catalogue. Not found while checkout is off.
 */
export function CartPage() {
  useDocumentTitle(`${t.title} — FULLA`);
  const config = useAppConfig();
  const cart = useCart();
  if (config.isPending) return <p role="status">{t.loading}</p>;
  if (config.data?.checkoutEnabled !== true) return <NotFoundPage />;
  if (cart.isPending) return <p role="status">{t.loading}</p>;
  if (cart.isError) {
    return (
      <p role="alert">
        {cart.error instanceof ApiError
          ? errorText(cart.error.code)
          : errorText("SERVICE_UNAVAILABLE")}
      </p>
    );
  }
  return <CartView cart={cart.data} />;
}

/** The page for a loaded cart (exported for the tests). */
export function CartView({ cart }: { cart: Cart }) {
  // The full card of a line comes from the feed the catalogue loads (GET /api/feed, cached),
  // and lives in the URL (?product=<id>) as there: a link opens it, «Назад» closes it. A
  // product the feed does not have (unpublished) has no card: its photo is not a button.
  const feed = useFeed({ enabled: cart.groups.length > 0 });
  const cards = useMemo(() => feed.data?.items ?? [], [feed.data]);
  const cardsById = useMemo(
    () => new Map(cards.map((card) => [card.id, card])),
    [cards],
  );
  const [params, setParams] = useSearchParams();
  const location = useLocation();
  const navigate = useNavigate();
  const openCard = productOfUrl(params, cards);
  const openProduct = (id: string) => {
    const state: ProductModalState = { productModal: true };
    setParams(withProduct(params, id), { state });
  };
  const closeProduct = () => {
    const action = closeAction(location.state, params);
    if (action.kind === "back") void navigate(-1);
    else setParams(action.params, { replace: true });
  };

  if (cart.groups.length === 0) {
    return (
      <section className={css.page} aria-labelledby="cart-title">
        <CartHead />
        <div className={styles.empty}>
          <p className={styles.subtitle}>{t.emptyTitle}</p>
          <p className={styles.muted}>{t.emptyText}</p>
          <Link to="/feed" className={styles.primary}>
            {t.startSwiping}
          </Link>
        </div>
      </section>
    );
  }
  const hasProblems = cart.groups.some((g) =>
    g.items.some((i) => i.problem !== undefined),
  );
  return (
    <section className={css.page} aria-labelledby="cart-title">
      <CartHead />
      <div className={css.layout}>
        <div className={css.groups}>
          {cart.groups.map((group) => (
            <section
              key={group.brandName}
              className={`${styles.panel} ${css.card}`}
              aria-label={group.brandName}
            >
              <h2 className={styles.subtitle}>{group.brandName}</h2>
              <ul className={css.lines}>
                {group.items.map((line) => (
                  <CartLineView
                    key={line.variantId}
                    line={line}
                    card={cardsById.get(line.productId) ?? null}
                    onOpen={openProduct}
                  />
                ))}
              </ul>
            </section>
          ))}
        </div>
        {/* The summary: «N товарів», the rows «Товари» and «Доставка», an empty stretch, a
            line, the big total (read out as «Разом: …»), «Оформити замовлення». */}
        <aside
          className={`${styles.panel} ${css.card} ${css.summary}`}
          aria-labelledby="cart-summary-title"
        >
          <h2 id="cart-summary-title" className={css.summaryTitle}>
            {t.itemsCount(cart.itemCount)}
          </h2>
          <dl className={css.summaryRows}>
            <div className={css.summaryRow}>
              <dt>{t.itemsLabel}</dt>
              <dd>{formatPrice(cart.totalUah)}</dd>
            </div>
            <div className={css.summaryRow}>
              <dt>{t.deliveryLabel}</dt>
              <dd>{t.deliveryValue}</dd>
            </div>
          </dl>
          <p className={css.note}>{t.deliveryPayer}</p>
          {cart.groups.length > 1 && (
            <p className={css.note}>{t.parcelsNote(cart.groups.length)}</p>
          )}
          <div className={css.summarySpacer} />
          <p className={css.total}>
            <span className={css.visuallyHidden}>{`${t.total}: `}</span>
            {formatPrice(cart.totalUah)}
          </p>
          {hasProblems && (
            <p
              id="cart-fix-problems"
              className={`${styles.problem} ${css.summaryProblem}`}
            >
              {t.fixProblems}
            </p>
          )}
          {cart.readyForCheckout ? (
            <Link
              to="/checkout"
              className={`${styles.primary} ${css.checkout}`}
            >
              {t.checkout}
            </Link>
          ) : (
            <button
              type="button"
              className={`${styles.primary} ${css.checkout}`}
              disabled
              aria-describedby={hasProblems ? "cart-fix-problems" : undefined}
            >
              {t.checkout}
            </button>
          )}
        </aside>
      </div>
      <ProductModal product={openCard} onClose={closeProduct} />
    </section>
  );
}

/**
 * The row above the card: «← Продовжити покупки» (to «Усі товари» on /) on the left and the
 * title «Кошик» in the middle of the page; on a phone the link sits above the title. In the
 * empty cart too: its own button goes to the swipe feed, not to the catalogue.
 */
export function CartHead() {
  return (
    <div className={css.head}>
      {/* Straight to «Усі товари» (shared/resultsScroll.ts), like «Всі товари» of the header
          menu: the catalogue scrolls to its heading once the feed is in; «Назад» returns here. */}
      <Link to="/" state={RESULTS_SCROLL_STATE} className={css.back}>
        <ChevronLeftIcon className={css.backIcon} />
        <span>{t.continueShopping}</span>
      </Link>
      {/* Focusable by script: it takes the focus once the last line is removed. */}
      <h1 id="cart-title" className={css.title} tabIndex={-1}>
        {t.title}
      </h1>
    </div>
  );
}

interface LineOpenerProps {
  line: CartLine;
  /** The product's full card; null (not in the feed) → nothing to open. */
  card: FeedCard | null;
  onOpen: (productId: string) => void;
}

/** The line's photo: a button that opens the card, or a plain photo when there is none. */
export function LinePhoto({ line, card, onOpen }: LineOpenerProps) {
  const photo = line.photoUrl ? (
    <img
      className={css.photo}
      src={line.photoUrl}
      alt=""
      loading="lazy"
      referrerPolicy="no-referrer"
    />
  ) : (
    <div className={css.photo} aria-hidden="true" />
  );
  if (card === null) return <div className={css.photoBox}>{photo}</div>;
  return (
    <button
      type="button"
      className={`${css.photoBox} ${css.photoButton}`}
      aria-label={t.openCard(line.name)}
      onClick={() => onOpen(card.id)}
    >
      {photo}
    </button>
  );
}

/** The line's name: opens the card too, or plain text when there is none. */
export function LineName({ line, card, onOpen }: LineOpenerProps) {
  if (card === null) return <p className={css.lineName}>{line.name}</p>;
  return (
    <p className={css.lineName}>
      <button
        type="button"
        className={css.nameButton}
        aria-label={t.openCard(line.name)}
        onClick={() => onOpen(card.id)}
      >
        {line.name}
      </button>
    </p>
  );
}

/** Which button asked «Видалити …?»: ✕ or «−» at quantity 1. Null = not asking. */
export type RemoveAsker = "remove" | "decrease" | null;

interface CartLineMarkupProps {
  line: CartLine;
  /** The product's full card (from the feed); null or left out → photo and name open nothing. */
  card?: FeedCard | null;
  onOpen?: (productId: string) => void;
  /** The last refused change of the line (the quantity is already back). */
  error: unknown;
  asking: RemoveAsker;
  /** ✕ or «−» at 1: opens the question, never removes by itself. */
  onAskRemove: (from: "remove" | "decrease") => void;
  /** «−» at 2 and more, «+»: no question. */
  onChangeQuantity: (quantity: number) => void;
  /** «Видалити» in the question: the only way to remove the line. */
  onConfirmRemove: () => void;
  /** «Скасувати» or Esc. */
  onCancelRemove: () => void;
  removeRef?: RefObject<HTMLButtonElement | null>;
  decreaseRef?: RefObject<HTMLButtonElement | null>;
  cancelRef?: RefObject<HTMLButtonElement | null>;
  confirmRef?: RefObject<HTMLDivElement | null>;
}

/** The id of the question's text (the dialog's aria-labelledby). */
export const removeQuestionId = (variantId: string) =>
  `cart-remove-${variantId}`;

/** Hook-free markup of one line (the tests read its element tree in node). */
export function CartLineMarkup({
  line,
  card = null,
  onOpen = () => {},
  error,
  asking,
  onAskRemove,
  onChangeQuantity,
  onConfirmRemove,
  onCancelRemove,
  removeRef,
  decreaseRef,
  cancelRef,
  confirmRef,
}: CartLineMarkupProps) {
  const max = maxQuantity(line);
  // «−» at 1 asks to remove the line, like ✕; it is never disabled for the quantity.
  const removesLine = line.quantity <= 1;
  const limitNote = stockLimitNote(line);
  // Can't be bought on FULLA now: no quantity to change, a link to the brand's page instead.
  const unavailable = line.problem === "PRODUCT_UNAVAILABLE";
  // Not in the sums (the brand's and «Разом»): the line total is gray and struck through.
  const excluded = line.problem !== undefined;
  const brandHref = unavailable ? withUtm(line.productUrl) : null;
  const questionId = removeQuestionId(line.variantId);
  const onConfirmKeyDown = (event: KeyboardEvent) => {
    if (event.key !== "Escape") return;
    event.preventDefault();
    event.stopPropagation();
    onCancelRemove();
  };

  return (
    <li className={css.line}>
      <LinePhoto line={line} card={card} onOpen={onOpen} />
      <div className={css.lineBody}>
        <LineName line={line} card={card} onOpen={onOpen} />
        {/* ✕ in the line's top right corner, level with the name (which keeps clear of it):
            asks «Видалити «…» з кошика?» first, like «−» at quantity 1. */}
        <button
          ref={removeRef}
          type="button"
          className={css.remove}
          data-cart-remove={line.variantId}
          aria-label={t.removeLabel(line.name)}
          aria-haspopup="dialog"
          aria-expanded={asking === "remove"}
          onClick={() => onAskRemove("remove")}
        >
          <CloseIcon className={css.removeIcon} />
        </button>
        <p className={styles.muted}>
          {t.sizeLabel(sizeName(line.size))}
          {line.color ? ` · ${line.color}` : ""}
        </p>
        <p className={css.price}>{formatPrice(line.priceUah)}</p>
        {line.problem !== undefined && (
          <p className={styles.problem}>{errorText(line.problem)}</p>
        )}
        {brandHref !== null && (
          <a
            className={css.brandLink}
            href={brandHref}
            target="_blank"
            rel="noopener noreferrer"
            aria-label={savedProductsTexts.goToBrandSiteLabel(line.name)}
          >
            {savedProductsTexts.goToBrandSite}
          </a>
        )}
        {error instanceof ApiError && (
          <p className={styles.problem} role="alert">
            {errorText(error.code)}
          </p>
        )}
      </div>
      <div className={css.controls}>
        {!unavailable && (
          <div className={css.quantity}>
            <div className={css.stepper} role="group" aria-label={t.quantity}>
              <button
                ref={removesLine ? decreaseRef : undefined}
                type="button"
                className={css.step}
                aria-label={removesLine ? t.removeFromCart : t.decrease}
                title={removesLine ? t.removeFromCart : t.decrease}
                aria-haspopup={removesLine ? "dialog" : undefined}
                aria-expanded={removesLine ? asking === "decrease" : undefined}
                onClick={() =>
                  removesLine
                    ? onAskRemove("decrease")
                    : onChangeQuantity(line.quantity - 1)
                }
              >
                −
              </button>
              <output className={css.count} aria-live="polite">
                {line.quantity}
              </output>
              <button
                type="button"
                className={css.step}
                aria-label={t.increase}
                title={t.increase}
                // The limit is checked here at once: the shown quantity is the cart's.
                disabled={line.quantity >= max}
                onClick={() => onChangeQuantity(line.quantity + 1)}
              >
                +
              </button>
            </div>
            {limitNote !== null && (
              <p className={css.limit} role="status">
                {limitNote}
              </p>
            )}
          </div>
        )}
        {excluded ? (
          <s className={`${css.lineTotal} ${css.excluded}`}>
            {formatPrice(line.lineTotalUah)}
          </s>
        ) : (
          <span className={css.lineTotal}>
            {formatPrice(line.lineTotalUah)}
          </span>
        )}
      </div>
      {asking !== null && (
        <div
          ref={confirmRef}
          className={css.confirm}
          role="alertdialog"
          aria-labelledby={questionId}
          onKeyDown={onConfirmKeyDown}
        >
          <p id={questionId} className={css.confirmQuestion}>
            {t.removeConfirmQuestion(line.name)}
          </p>
          <div className={css.confirmButtons}>
            <button
              ref={cancelRef}
              type="button"
              className={css.confirmButton}
              onClick={onCancelRemove}
            >
              {t.removeConfirmCancel}
            </button>
            <button
              type="button"
              className={css.confirmButton}
              data-danger=""
              onClick={onConfirmRemove}
            >
              {t.removeConfirmYes}
            </button>
          </div>
        </div>
      )}
    </li>
  );
}

/**
 * One line with its state: removing it (✕, or «−» at quantity 1) first asks
 * «Видалити «…» з кошика?». The focus goes to «Скасувати»; «Скасувати», Esc or a click outside
 * the question closes it, and the focus comes back to the button that asked (not after a click
 * elsewhere: that click keeps its own target). The request goes only after «Видалити»; the
 * focus then moves to the next line's ✕ (the previous one's after the last line) or the title.
 */
function CartLineView({ line, card, onOpen }: LineOpenerProps) {
  // Optimistic (cartSync.ts): the quantity and the sums change at once, nothing is disabled
  // while a request is on its way; a refused change comes back with its error.
  const setQuantity = useSetCartQuantity();
  const remove = useRemoveCartItem();
  const error = useCartLineError(line.variantId);
  // The number shown: changed by a click at once (no wait for any render of the cache), and
  // brought back in line whenever the cart's quantity changes (the server's answer, a rollback).
  const [quantity, setLocalQuantity] = useState(line.quantity);
  const [cartQuantity, setCartQuantity] = useState(line.quantity);
  if (line.quantity !== cartQuantity) {
    setCartQuantity(line.quantity);
    setLocalQuantity(line.quantity);
  }
  const [asking, setAsking] = useState<RemoveAsker>(null);
  const removeRef = useRef<HTMLButtonElement>(null);
  const decreaseRef = useRef<HTMLButtonElement>(null);
  const cancelRef = useRef<HTMLButtonElement>(null);
  const confirmRef = useRef<HTMLDivElement>(null);
  /** The button to focus after the question closes, once the update is on the screen. */
  const focusBack = useRef<HTMLButtonElement | null>(null);

  // The question opened: the focus goes to «Скасувати».
  useEffect(() => {
    if (asking !== null) cancelRef.current?.focus();
  }, [asking]);

  // After every render: give the focus back to the button that asked, if one is waiting.
  useEffect(() => {
    if (asking !== null || focusBack.current === null) return;
    focusBack.current.focus();
    focusBack.current = null;
  });

  // A press outside the question closes it (the focus stays where that press put it).
  useEffect(() => {
    if (asking === null) return;
    const onPointerDown = (event: PointerEvent) => {
      const box = confirmRef.current;
      if (box !== null && !box.contains(event.target as Node)) setAsking(null);
    };
    document.addEventListener("pointerdown", onPointerDown);
    return () => document.removeEventListener("pointerdown", onPointerDown);
  }, [asking]);

  const cancel = () => {
    focusBack.current =
      asking === "decrease" ? decreaseRef.current : removeRef.current;
    setAsking(null);
  };

  return (
    <CartLineMarkup
      line={
        quantity === line.quantity
          ? line
          : { ...line, quantity, lineTotalUah: line.priceUah * quantity }
      }
      card={card}
      onOpen={onOpen}
      error={error}
      asking={asking}
      onAskRemove={setAsking}
      onChangeQuantity={(next) => {
        setLocalQuantity(next);
        // The cache too (cartSync.ts): the sums, the header badge and the debounced request.
        setQuantity(line.variantId, next);
      }}
      // The line leaves at once; if the server refuses, it comes back with the error.
      onConfirmRemove={() => {
        setAsking(null);
        const next = focusAfterRemoving(line.variantId);
        remove(line.variantId);
        // Once the line is off the screen: the next line's ✕, or the page's title.
        requestAnimationFrame(() => focusCartTarget(next));
      }}
      onCancelRemove={cancel}
      removeRef={removeRef}
      decreaseRef={decreaseRef}
      cancelRef={cancelRef}
      confirmRef={confirmRef}
    />
  );
}

/**
 * Where the focus goes once a line is removed: the next line's ✕ (the previous one's after
 * the last line), or — no line left — null, the page's title.
 */
export function nextRemoveTarget(
  variantIds: readonly string[],
  removed: string,
): string | null {
  const at = variantIds.indexOf(removed);
  if (at === -1) return null;
  return variantIds[at + 1] ?? variantIds[at - 1] ?? null;
}

/** The lines on the screen, in order, by their ✕ (data-cart-remove). */
function focusAfterRemoving(removed: string): string | null {
  const ids = [
    ...document.querySelectorAll<HTMLElement>("[data-cart-remove]"),
  ].map((button) => button.dataset.cartRemove ?? "");
  return nextRemoveTarget(ids, removed);
}

function focusCartTarget(variantId: string | null) {
  const button =
    variantId === null
      ? null
      : document.querySelector<HTMLElement>(
          `[data-cart-remove="${CSS.escape(variantId)}"]`,
        );
  (button ?? document.getElementById("cart-title"))?.focus();
}
