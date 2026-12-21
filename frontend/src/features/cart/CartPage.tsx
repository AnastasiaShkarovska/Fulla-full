import {
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
  type KeyboardEvent,
  type ReactNode,
  type RefObject,
} from "react";
import { useQueryClient } from "@tanstack/react-query";
import { Link, useLocation, useNavigate, useSearchParams } from "react-router";
import type { Cart, CartLine, FeedCard, ProductVariant } from "../../api/types";
import { ApiError } from "../../api/client";
import { useAppConfig, usePlatformDiscounts } from "../../shared/appConfig";
import {
  getProductVariants,
  useAddToCart,
  useCart,
  useCartLineError,
  useRemoveCartItem,
  useSetCartQuantity,
} from "../../shared/cart/cartApi";
import {
  availableGroups,
  maxQuantity,
  sizeName,
  stockLimitNote,
  unavailableActions,
  unavailableCount,
  unavailableText,
} from "../../shared/cart/cartView";
import {
  SizePickerView,
  type SizePickerState,
} from "../../shared/cart/AddToCart";
import { openModal } from "../../shared/modalControl";
import { addToFavorites } from "../../shared/productLists";
import {
  showFavoritesLimit,
  useFavoritesLimit,
} from "../../shared/favoritesLimit";
import styles from "../../shared/cart/shop.module.css";
import css from "./CartPage.module.css";
import { useDocumentTitle } from "../../shared/documentTitle";
import {
  cartTexts as t,
  errorText,
  savedProductsTexts,
} from "../../shared/messages";
import { NotFoundPage } from "../../shared/NotFoundPage";
import { formatPrice } from "../../shared/price";
import { discountLabel } from "../../shared/cart/Discounts";
import { useCartQuote } from "../../shared/cart/quote";
import { discountTexts, tailoringTexts } from "../../shared/messages";
import { SalePrice } from "../../shared/SalePrice/SalePrice";
import { CloseIcon } from "../../shared/icons";
import { measurementSummary } from "../../shared/tailoring/measurements";
import { ChangeMeasurementsDialog } from "../../shared/tailoring/ChangeMeasurementsDialog";
import { PageHeading } from "../../shared/PageHeading/PageHeading";
import { createTwoStepConfirm } from "../../shared/twoStepConfirm";
import { RESULTS_SCROLL_STATE } from "../../shared/resultsScroll";
import { useFeed } from "../../shared/feedQuery";
import { withUtm } from "../../shared/links";
import { ProductModal } from "../../shared/SavedProducts/ProductModal";
import {
  backSteps,
  closeAction,
  productOfUrl,
  withProduct,
  type ProductModalState,
} from "../catalog/productParam";
import { useBlockingQuery } from "../../shared/HedgehogScreen/blockingLoad";

/**
 * /cart (ADR-0029): the lines grouped by brand (each brand sends its own parcel), quantity,
 * removal, the subtotal of each brand and the total, «Оформити замовлення». The photo and the
 * name of a line open the product card, as in the catalogue. Not found while checkout is off.
 */
export function CartPage() {
  useDocumentTitle(`${t.title} — FULLA`);
  const config = useAppConfig();
  const cart = useCart();
  useBlockingQuery(cart);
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
  // «Щасливий свайп»: the server's quote without a promo code shows its line here too.
  const quote = useCartQuote(cart);
  // ADR-0033: FULLA's own discounts are hidden while they are off.
  const platformDiscounts = usePlatformDiscounts();
  const lucky = platformDiscounts
    ? (quote.data?.discounts ?? []).filter(
        (d) => d.kind === "LUCKY" && d.amountUah > 0,
      )
    : [];
  const totalUah =
    cart.totalUah - lucky.reduce((sum, d) => sum + d.amountUah, 0);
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
    if (action.kind === "back") void navigate(backSteps(action));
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
  // Lines that can't be ordered now stay in the cart, out of the sums and the order.
  const unavailable = unavailableCount(cart.groups);
  const parcels = availableGroups(cart.groups).length;
  return (
    <section className={css.page} aria-labelledby="cart-title">
      <CartHead />
      <div className={css.layout}>
        <div className={css.groups}>
          {cart.groups.map((group) => {
            // Every line of the brand unavailable: the brand's card is muted too.
            const allOut = group.items.every((line) => !line.available);
            return (
              <section
                key={group.brandName}
                className={`${styles.panel} ${css.card}`}
                aria-label={group.brandName}
                data-unavailable={allOut || undefined}
              >
                <h2 className={styles.subtitle}>{group.brandName}</h2>
                {allOut && <p className={css.brandOut}>{t.brandUnavailable}</p>}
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
            );
          })}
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
            {lucky.map((discount) => (
              <div
                key={discount.kind}
                className={`${css.summaryRow} ${css.discountRow}`}
                data-discount={discount.kind}
              >
                <dt>{discountLabel(discount)}</dt>
                <dd>{discountTexts.minus(formatPrice(discount.amountUah))}</dd>
              </div>
            ))}
            <div className={css.summaryRow}>
              <dt>{t.deliveryLabel}</dt>
              <dd>{t.deliveryValue}</dd>
            </div>
          </dl>
          <p className={css.note}>{t.deliveryPayer}</p>
          {/* Only the brands with an available line send a parcel. */}
          {parcels > 1 && <p className={css.note}>{t.parcelsNote(parcels)}</p>}
          <div className={css.summarySpacer} />
          <p className={css.total}>
            <span className={css.visuallyHidden}>{`${t.total}: `}</span>
            {formatPrice(totalUah)}
          </p>
          {/* A calm note (not an error): those lines stay in the cart, the rest is ordered. */}
          {unavailable > 0 && cart.readyForCheckout && (
            <p className={css.unavailableNote} data-unavailable-note="">
              {t.someUnavailable(unavailable)}{" "}
              <button
                type="button"
                className={css.showUnavailable}
                onClick={showFirstUnavailable}
              >
                {t.showUnavailable}
              </button>
            </p>
          )}
          {!cart.readyForCheckout && (
            <p id="cart-all-unavailable" className={css.unavailableNote}>
              {t.allUnavailable}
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
              aria-describedby="cart-all-unavailable"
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
    // «← Продовжити покупки» goes straight to «Усі товари» (shared/resultsScroll.ts), like «Всі
    // товари» of the header menu; the title takes the focus once the last line is removed.
    <PageHeading
      backTo="/"
      backState={RESULTS_SCROLL_STATE}
      backLabel={t.continueShopping}
      title={t.title}
      titleId="cart-title"
      focusableTitle
    />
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

interface CartLineMarkupProps {
  line: CartLine;
  /** The product's full card (from the feed); null or left out → photo and name open nothing. */
  card?: FeedCard | null;
  onOpen?: (productId: string) => void;
  /** The last refused change of the line (the quantity is already back). */
  error: unknown;
  /** «Точно видалити?» is up in the corner instead of the ✕ (shared/twoStepConfirm.ts). */
  confirming: boolean;
  /** The corner button: ✕ asks, «Точно видалити?» removes. */
  onRemovePress: () => void;
  /** «−» at quantity 1: only asks (brings up «Точно видалити?»), never removes by itself. */
  onAskRemove: () => void;
  /** Esc on «Точно видалити?»: the ✕ comes back at once. */
  onCancelRemove: () => void;
  /** «−» at 2 and more, «+»; «Зменшити до N» of an unavailable line too. */
  onChangeQuantity: (quantity: number) => void;
  removeRef?: RefObject<HTMLButtonElement | null>;
  /** An unavailable line: «Обрати інший розмір» (the size window with the sizes in stock). */
  onChooseOtherSize?: () => void;
  /** An unavailable line: «У вподобане» (saved there, then out of the cart). */
  onMoveToFavorites?: () => void;
  /** The size window of «Обрати інший розмір», while it is open. */
  sizePicker?: ReactNode;
  /** A line «під мірки»: «Змінити» opens its measurements (api.md §2.8). */
  onChangeMeasurements?: () => void;
  changeRef?: RefObject<HTMLButtonElement | null>;
  /** The «Змінити» window, while it is open. */
  measurementsDialog?: ReactNode;
}

/** Hook-free markup of one line (the tests read its element tree in node). */
export function CartLineMarkup({
  line,
  card = null,
  onOpen = () => {},
  error,
  confirming,
  onRemovePress,
  onAskRemove,
  onCancelRemove,
  onChangeQuantity,
  removeRef,
  onChooseOtherSize = () => {},
  onMoveToFavorites = () => {},
  sizePicker = null,
  onChangeMeasurements = () => {},
  changeRef,
  measurementsDialog = null,
}: CartLineMarkupProps) {
  const max = maxQuantity(line);
  // «−» at 1 asks to remove the line, like ✕; it is never disabled for the quantity.
  const removesLine = line.quantity <= 1;
  const limitNote = stockLimitNote(line);
  // Can't be ordered now: gray, struck-through price, the reason in a pill instead of the
  // quantity, and what can be done under it. Out of the sums and of the order.
  const reason = unavailableText(line);
  const unavailable = reason !== null;
  const actions = unavailableActions(line);
  const reasonId = `cart-unavailable-${line.variantId}`;
  // Withdrawn, or a brand that takes no orders now: its own site may still sell it.
  const brandHref =
    line.unavailableReason === "WITHDRAWN" ||
    line.unavailableReason === "BRAND_UNAVAILABLE"
      ? withUtm(line.productUrl)
      : null;
  const onRemoveKeyDown = (event: KeyboardEvent) => {
    if (!confirming || event.key !== "Escape") return;
    event.preventDefault();
    event.stopPropagation();
    onCancelRemove();
  };

  return (
    <li
      className={css.line}
      data-unavailable-line={unavailable || undefined}
      // «Показати» of the summary brings the focus here.
      tabIndex={unavailable ? -1 : undefined}
      aria-describedby={unavailable ? reasonId : undefined}
    >
      {unavailable && (
        <span id={reasonId} className={css.visuallyHidden}>
          {t.unavailableDescription(reason)}
        </span>
      )}
      {/* The line's content, from the photo's top: the ✕ is placed against it, so it is in the
          same place in every line whatever the space above (none on a group's first line). */}
      <div className={css.lineInner}>
        <LinePhoto line={line} card={card} onOpen={onOpen} />
        {/* The line's very top right corner (the text keeps clear of it): ✕, and after a first
          press «Точно видалити?» for 4 s — a second press removes. */}
        <button
          ref={removeRef}
          type="button"
          className={css.remove}
          data-cart-remove={line.variantId}
          data-confirming={confirming || undefined}
          aria-label={confirming ? undefined : t.removeLabel(line.name)}
          aria-live="polite"
          onClick={onRemovePress}
          onKeyDown={onRemoveKeyDown}
        >
          {confirming ? (
            t.removeConfirm
          ) : (
            <CloseIcon className={css.removeIcon} />
          )}
        </button>
        <div className={css.lineBody}>
          <LineName line={line} card={card} onOpen={onOpen} />
          <p className={styles.muted}>
            {line.tailored === true
              ? tailoringTexts.cartSize
              : t.sizeLabel(sizeName(line.size))}
            {line.color ? ` · ${line.color}` : ""}
          </p>
          {/* «Під мірки»: «Груди 88 · Талія 68 · Стегна 94», the sewing days, «Змінити». */}
          {line.tailored === true && (
            <div className={css.measured} data-cart-measured="">
              <p className={styles.muted}>
                {measurementSummary(line.measurements)}
              </p>
              {line.leadTimeMinDays !== undefined &&
                line.leadTimeMaxDays !== undefined && (
                  <p className={styles.muted}>
                    {tailoringTexts.leadTime(
                      line.leadTimeMinDays,
                      line.leadTimeMaxDays,
                    )}
                  </p>
                )}
              <button
                ref={changeRef}
                type="button"
                className={css.changeMeasurements}
                aria-label={tailoringTexts.changeLabel(line.name)}
                aria-haspopup="dialog"
                onClick={onChangeMeasurements}
              >
                {tailoringTexts.change}
              </button>
              {measurementsDialog}
            </div>
          )}
          {/* A brand's sale: the price red, the old one struck through. An unavailable line:
              the price muted and struck through. */}
          {unavailable ? (
            <p className={`${css.price} ${css.priceOut}`}>
              <s>{formatPrice(line.priceUah)}</s>
            </p>
          ) : (
            <SalePrice card={line} className={css.price} showEnd={false} />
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
                  type="button"
                  className={css.step}
                  aria-label={removesLine ? t.removeFromCart : t.decrease}
                  title={removesLine ? t.removeFromCart : t.decrease}
                  onClick={() =>
                    removesLine
                      ? onAskRemove()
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
          {unavailable && (
            <div className={css.outBox}>
              <p className={css.reasonPill}>{reason}</p>
              <div className={css.outActions}>
                {actions.otherSize && (
                  <button
                    type="button"
                    className={css.outAction}
                    onClick={onChooseOtherSize}
                  >
                    {t.chooseOtherSize}
                  </button>
                )}
                {actions.reduceTo !== null && (
                  <button
                    type="button"
                    className={css.outAction}
                    onClick={() => onChangeQuantity(actions.reduceTo!)}
                  >
                    {t.reduceTo(actions.reduceTo)}
                  </button>
                )}
                <button
                  type="button"
                  className={css.outAction}
                  aria-label={t.moveToFavoritesLabel(line.name)}
                  onClick={onMoveToFavorites}
                >
                  {t.moveToFavorites}
                </button>
              </div>
              {sizePicker}
            </div>
          )}
          {unavailable ? (
            <s className={`${css.lineTotal} ${css.excluded}`}>
              {formatPrice(line.lineTotalUah)}
            </s>
          ) : (
            <span className={css.lineTotal}>
              {formatPrice(line.lineTotalUah)}
            </span>
          )}
        </div>
      </div>
    </li>
  );
}

/**
 * One line with its state. Removing it takes two presses (shared/twoStepConfirm.ts, as
 * «Очистити все» of «Вподобане»): ✕ — or «−» at quantity 1 — brings up «Точно видалити?» in
 * the corner (the focus on it), a second press on it within 4 s removes the line; without it,
 * or on Esc, the ✕ comes back. After the removal the focus goes to the next line's ✕ (the
 * previous one's after the last line), or to the title once no line is left.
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
  const [confirming, setConfirming] = useState(false);
  const [confirm] = useState(() => createTwoStepConfirm(setConfirming));
  useEffect(() => () => confirm.dispose(), [confirm]);
  const removeRef = useRef<HTMLButtonElement>(null);
  // «−» at 1 asked: the focus moves to «Точно видалити?» once it is on the screen (the render
  // that brings it up runs this effect).
  const focusRemove = useRef(false);
  useEffect(() => {
    if (!focusRemove.current) return;
    focusRemove.current = false;
    removeRef.current?.focus();
  });

  const removeLine = () => {
    const next = focusAfterRemoving(line.variantId);
    // The line leaves at once; if the server refuses, it comes back with the error.
    remove(line.variantId);
    // Once the line is off the screen: the next line's ✕, or the page's title.
    requestAnimationFrame(() => focusCartTarget(next));
  };

  // «У вподобане»: saved there (the same rule and limit as the heart), then out of the cart.
  const favoritesLimit = useFavoritesLimit().limit;
  const moveToFavorites = () => {
    const result = addToFavorites(
      {
        id: line.productId,
        name: line.name,
        brandName: line.brandName,
        priceUah: line.priceUah,
        photoUrl: line.photoUrl ?? "",
        productUrl: line.productUrl,
      },
      undefined,
      favoritesLimit,
    );
    if (result === "limit") {
      showFavoritesLimit();
      return;
    }
    removeLine();
  };

  // «Обрати інший розмір»: the size window with only the sizes in stock; the chosen one goes
  // into the cart in place of this line (as many as fit), and this line leaves.
  const client = useQueryClient();
  const add = useAddToCart();
  const [sizes, setSizes] = useState<readonly ProductVariant[] | null>(null);
  const [picker, setPicker] = useState<SizePickerState>(PICKER_CLOSED);
  const chooseOtherSize = () => {
    void client
      .fetchQuery({
        queryKey: ["variants", line.productId],
        queryFn: () => getProductVariants(line.productId),
        staleTime: 0,
      })
      .then((data) => {
        setSizes(otherSizes(data.variants, line.variantId));
        setPicker({ open: true, pendingId: null, error: null });
      })
      .catch(() => {
        setSizes([]);
        setPicker({
          open: true,
          pendingId: null,
          error: errorText("SERVICE_UNAVAILABLE"),
        });
      });
  };
  const pickSize = (variantId: string) => {
    const variant = sizes?.find((v) => v.id === variantId);
    const quantity = Math.max(
      1,
      Math.min(line.quantity, variant?.stock ?? line.quantity),
    );
    setPicker({ open: true, pendingId: variantId, error: null });
    add.mutate(
      { variantId, quantity },
      {
        onSuccess: () => {
          setPicker(PICKER_CLOSED);
          setSizes(null);
          remove(line.variantId);
        },
        onError: (error) =>
          setPicker({
            open: true,
            pendingId: null,
            error:
              error instanceof ApiError
                ? errorText(error.code)
                : errorText("SERVICE_UNAVAILABLE"),
          }),
      },
    );
  };
  const closePicker = () => {
    setPicker(PICKER_CLOSED);
    setSizes(null);
  };
  // «Змінити» of a line «під мірки».
  const [changing, setChanging] = useState(false);
  const changeRef = useRef<HTMLButtonElement>(null);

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
      confirming={confirming}
      onRemovePress={() => confirm.press(removeLine)}
      onAskRemove={() => {
        // Already up: no new render to wait for (and none to leave the flag for).
        if (confirming) removeRef.current?.focus();
        else focusRemove.current = true;
        confirm.ask();
      }}
      onCancelRemove={() => confirm.cancel()}
      onChangeQuantity={(next) => {
        setLocalQuantity(next);
        // The cache too (cartSync.ts): the sums, the header badge and the debounced request.
        setQuantity(line.variantId, next);
      }}
      removeRef={removeRef}
      onChooseOtherSize={chooseOtherSize}
      onMoveToFavorites={moveToFavorites}
      onChangeMeasurements={() => setChanging(true)}
      changeRef={changeRef}
      measurementsDialog={
        changing ? (
          <ChangeMeasurementsDialog
            line={line}
            opener={changeRef}
            onClose={() => setChanging(false)}
          />
        ) : null
      }
      sizePicker={
        picker.open && sizes !== null ? (
          <CartSizePicker
            picker={picker}
            variants={sizes}
            onPick={pickSize}
            onClose={closePicker}
          />
        ) : null
      }
    />
  );
}

const PICKER_CLOSED: SizePickerState = {
  open: false,
  pendingId: null,
  error: null,
};

/**
 * The sizes «Обрати інший розмір» offers: in stock now, not the line's own (exported for the
 * tests).
 */
export function otherSizes(
  variants: readonly ProductVariant[],
  currentId: string,
): ProductVariant[] {
  return variants.filter(
    (variant) => variant.available && variant.id !== currentId,
  );
}

/** The site's size window (shared/cart/AddToCart.tsx), opened as a modal over the cart. */
function CartSizePicker({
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

/** «Показати»: the first unavailable line comes into view and takes the focus. */
function showFirstUnavailable() {
  const line = document.querySelector<HTMLElement>("[data-unavailable-line]");
  if (line === null) return;
  const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  line.scrollIntoView({
    behavior: reduce ? "auto" : "smooth",
    block: "center",
  });
  line.focus({ preventScroll: true });
}
