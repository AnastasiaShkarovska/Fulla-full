import { useMemo } from "react";
import { Link, useLocation, useNavigate, useSearchParams } from "react-router";
import type { Cart, CartLine, FeedCard } from "../../api/types";
import { ApiError } from "../../api/client";
import { useAppConfig } from "../../shared/appConfig";
import {
  useCart,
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
import { cartTexts as t, errorText } from "../../shared/messages.uk";
import { NotFoundPage } from "../../shared/NotFoundPage";
import { formatPrice } from "../../shared/price";
import { useFeed } from "../../shared/feedQuery";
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
        <h1 id="cart-title" className={css.title}>
          {t.title}
        </h1>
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
      <h1 id="cart-title" className={css.title}>
        {t.title}
      </h1>
      <div className={css.layout}>
        <div className={css.groups}>
          {cart.groups.map((group) => (
            <section
              key={group.brandName}
              className={`${styles.panel} ${css.card}`}
              aria-label={group.brandName}
            >
              <div className={styles.panelHead}>
                <h2 className={styles.subtitle}>{group.brandName}</h2>
                <p className={styles.muted}>
                  {t.brandSubtotal}: {formatPrice(group.subtotalUah)}
                </p>
              </div>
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
        <aside className={`${styles.panel} ${css.card} ${css.summary}`}>
          <p className={css.summaryRow}>
            <span>{t.itemsCount(cart.itemCount)}</span>
          </p>
          <p className={`${css.summaryRow} ${css.total}`}>
            <span>{t.total}</span>
            <span>{formatPrice(cart.totalUah)}</span>
          </p>
          <p className={css.note}>{t.delivery}</p>
          {cart.groups.length > 1 && (
            <p className={css.note}>{t.parcelsNote(cart.groups.length)}</p>
          )}
          {hasProblems && <p className={styles.problem}>{t.fixProblems}</p>}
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

function CartLineView({ line, card, onOpen }: LineOpenerProps) {
  const setQuantity = useSetCartQuantity();
  const remove = useRemoveCartItem();
  const max = maxQuantity(line);
  const busy = setQuantity.isPending || remove.isPending;
  const error = setQuantity.error ?? remove.error;
  const change = (quantity: number) =>
    setQuantity.mutate({ variantId: line.variantId, quantity });
  // «−» at 1 removes the line, like «Видалити»; it is never disabled for the quantity.
  const removesLine = line.quantity <= 1;
  const limitNote = stockLimitNote(line);

  return (
    <li className={css.line}>
      <LinePhoto line={line} card={card} onOpen={onOpen} />
      <div className={css.lineBody}>
        <LineName line={line} card={card} onOpen={onOpen} />
        <p className={styles.muted}>
          {t.sizeLabel(sizeName(line.size))}
          {line.color ? ` · ${line.color}` : ""}
        </p>
        <p className={css.price}>{formatPrice(line.priceUah)}</p>
        {line.problem !== undefined && (
          <p className={styles.problem}>{errorText(line.problem)}</p>
        )}
        {error instanceof ApiError && (
          <p className={styles.problem} role="alert">
            {errorText(error.code)}
          </p>
        )}
      </div>
      <div className={css.controls}>
        <div className={css.quantity}>
          <div className={css.stepper} role="group" aria-label={t.quantity}>
            <button
              type="button"
              className={css.step}
              aria-label={removesLine ? t.removeFromCart : t.decrease}
              title={removesLine ? t.removeFromCart : t.decrease}
              disabled={busy}
              onClick={() =>
                removesLine
                  ? remove.mutate(line.variantId)
                  : change(line.quantity - 1)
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
              disabled={busy || line.quantity >= max}
              onClick={() => change(line.quantity + 1)}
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
        <span className={css.lineTotal}>{formatPrice(line.lineTotalUah)}</span>
        <button
          type="button"
          className={css.remove}
          aria-label={t.removeLabel(line.name)}
          disabled={busy}
          onClick={() => remove.mutate(line.variantId)}
        >
          {t.remove}
        </button>
      </div>
    </li>
  );
}
