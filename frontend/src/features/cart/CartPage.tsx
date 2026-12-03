import { Link } from "react-router";
import type { Cart, CartLine } from "../../api/types";
import { ApiError } from "../../api/client";
import { useAppConfig } from "../../shared/appConfig";
import {
  useCart,
  useRemoveCartItem,
  useSetCartQuantity,
} from "../../shared/cart/cartApi";
import { maxQuantity, sizeName } from "../../shared/cart/cartView";
import styles from "../../shared/cart/shop.module.css";
import { useDocumentTitle } from "../../shared/documentTitle";
import { cartTexts as t, errorText } from "../../shared/messages.uk";
import { NotFoundPage } from "../../shared/NotFoundPage";
import { formatPrice } from "../../shared/price";

/**
 * /cart (ADR-0029): the lines grouped by brand (each brand sends its own parcel), quantity,
 * removal, the subtotal of each brand and the total, «Оформити замовлення». Not found while
 * checkout is off.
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
  if (cart.groups.length === 0) {
    return (
      <section className={styles.page} aria-labelledby="cart-title">
        <h1 id="cart-title" className={styles.title}>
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
    <section className={styles.page} aria-labelledby="cart-title">
      <h1 id="cart-title" className={styles.title}>
        {t.title}
      </h1>
      <div className={styles.layout}>
        <div className={styles.list}>
          {cart.groups.map((group) => (
            <section
              key={group.brandName}
              className={styles.panel}
              aria-label={group.brandName}
            >
              <div className={styles.panelHead}>
                <h2 className={styles.subtitle}>{group.brandName}</h2>
                <p className={styles.muted}>
                  {t.brandSubtotal}: {formatPrice(group.subtotalUah)}
                </p>
              </div>
              <ul className={styles.list}>
                {group.items.map((line) => (
                  <CartLineView key={line.variantId} line={line} />
                ))}
              </ul>
            </section>
          ))}
        </div>
        <aside className={`${styles.panel} ${styles.sticky}`}>
          <p className={styles.row}>
            <span>{t.itemsCount(cart.itemCount)}</span>
          </p>
          <p className={`${styles.row} ${styles.total}`}>
            <span>{t.total}</span>
            <span>{formatPrice(cart.totalUah)}</span>
          </p>
          <p className={styles.muted}>{t.delivery}</p>
          {cart.groups.length > 1 && (
            <p className={styles.muted}>{t.parcelsNote(cart.groups.length)}</p>
          )}
          {hasProblems && <p className={styles.problem}>{t.fixProblems}</p>}
          {cart.readyForCheckout ? (
            <Link to="/checkout" className={`${styles.primary} ${styles.wide}`}>
              {t.checkout}
            </Link>
          ) : (
            <button
              type="button"
              className={`${styles.primary} ${styles.wide}`}
              disabled
            >
              {t.checkout}
            </button>
          )}
        </aside>
      </div>
    </section>
  );
}

function CartLineView({ line }: { line: CartLine }) {
  const setQuantity = useSetCartQuantity();
  const remove = useRemoveCartItem();
  const max = maxQuantity(line);
  const busy = setQuantity.isPending || remove.isPending;
  const error = setQuantity.error ?? remove.error;
  const change = (quantity: number) =>
    setQuantity.mutate({ variantId: line.variantId, quantity });

  return (
    <li className={styles.line}>
      {line.photoUrl ? (
        <img
          className={styles.photo}
          src={line.photoUrl}
          alt=""
          loading="lazy"
          referrerPolicy="no-referrer"
        />
      ) : (
        <div className={styles.photo} aria-hidden="true" />
      )}
      <div className={styles.lineBody}>
        <p className={styles.lineName}>{line.name}</p>
        <p className={styles.muted}>
          {t.sizeLabel(sizeName(line.size))}
          {line.color ? ` · ${line.color}` : ""}
        </p>
        <p className={styles.price}>{formatPrice(line.priceUah)}</p>
        {line.problem !== undefined && (
          <p className={styles.problem}>{errorText(line.problem)}</p>
        )}
        <div className={styles.lineControls}>
          <div className={styles.stepper} role="group" aria-label={t.quantity}>
            <button
              type="button"
              aria-label={t.decrease}
              disabled={busy || line.quantity <= 1}
              onClick={() => change(line.quantity - 1)}
            >
              −
            </button>
            <output aria-live="polite">{line.quantity}</output>
            <button
              type="button"
              aria-label={t.increase}
              disabled={busy || line.quantity >= max}
              onClick={() => change(line.quantity + 1)}
            >
              +
            </button>
          </div>
          <span className={styles.price}>{formatPrice(line.lineTotalUah)}</span>
          <button
            type="button"
            className={styles.textButton}
            aria-label={t.removeLabel(line.name)}
            disabled={busy}
            onClick={() => remove.mutate(line.variantId)}
          >
            {t.remove}
          </button>
        </div>
        {error instanceof ApiError && (
          <p className={styles.problem} role="alert">
            {errorText(error.code)}
          </p>
        )}
      </div>
    </li>
  );
}
