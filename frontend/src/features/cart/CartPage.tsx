import { Link } from "react-router";
import type { Cart, CartLine } from "../../api/types";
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
import {
  cartTexts as t,
  errorText,
  savedProductsTexts,
} from "../../shared/messages.uk";
import { NotFoundPage } from "../../shared/NotFoundPage";
import { formatPrice } from "../../shared/price";
import { withUtm } from "../../shared/links";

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
                {/* None of the brand's lines can be ordered: no «Разом у бренду: 0 грн». */}
                {group.items.some((i) => i.problem === undefined) && (
                  <p className={styles.muted}>
                    {t.brandSubtotal}: {formatPrice(group.subtotalUah)}
                  </p>
                )}
              </div>
              <ul className={css.lines}>
                {group.items.map((line) => (
                  <CartLineView key={line.variantId} line={line} />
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
          {hasProblems && (
            <p id="cart-fix-problems" className={styles.problem}>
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
  // «−» at 1 removes the line, like «Видалити»; it is never disabled for the quantity.
  const removesLine = line.quantity <= 1;
  const limitNote = stockLimitNote(line);
  // Can't be bought on FULLA now: no quantity to change, a link to the brand's page instead.
  const unavailable = line.problem === "PRODUCT_UNAVAILABLE";
  // Not in the sums (the brand's and «Разом»): the line total is gray and struck through.
  const excluded = line.problem !== undefined;
  const brandHref = unavailable ? withUtm(line.productUrl) : null;

  return (
    <li className={css.line}>
      {line.photoUrl ? (
        <img
          className={css.photo}
          src={line.photoUrl}
          alt=""
          loading="lazy"
          referrerPolicy="no-referrer"
        />
      ) : (
        <div className={css.photo} aria-hidden="true" />
      )}
      <div className={css.lineBody}>
        <p className={css.lineName}>{line.name}</p>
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
