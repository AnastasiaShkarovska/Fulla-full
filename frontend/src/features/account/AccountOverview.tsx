import type { ReactNode } from "react";
import { Link } from "react-router";
import type { OrderSummary } from "../../api/types";
import { accountPath, type AccountEdit } from "../../shared/accountTabs";
import {
  buyerProfileTexts as t,
  orderStatusTexts,
  myOrdersTexts,
} from "../../shared/messages";
import { formatPrice } from "../../shared/price";
import type { SavedProduct } from "../../shared/productLists";
import { orderStatus, orderStep } from "./orderProgress";
import styles from "./AccountPage.module.css";

export type FavoriteThumb = Pick<SavedProduct, "id" | "name" | "photoUrl">;

/** "off" = no checkout on the platform, so no orders; "error" = the load failed. */
export type AccountOrders =
  readonly OrderSummary[] | "loading" | "off" | "error";

/** A saved value; null = nothing saved («+ Додати»); "loading" / "error" = not known. */
export type AccountValue = { text: string } | "loading" | "error" | null;

export interface AccountOverviewProps {
  orders: AccountOrders;
  /** Photos of the latest order's things (they come with its details, a little later). */
  orderPhotos?: readonly string[];
  favoritesCount: number;
  favoritesLimit: number;
  /** Up to 4 last liked products, newest first. */
  latestFavorites?: readonly FavoriteThumb[];
  name: string;
  phone: AccountValue;
  delivery: AccountValue;
  /** null = not known yet: no FULLA+ card. */
  plusActive: boolean | null;
  /** Where «Приміряти зараз» leads: the feed, or the photo to try on with, when none yet. */
  tryOnPath: string;
}

/** «Огляд» of /account: hook-free cards, two in a row from a tablet. */
export function AccountOverview({
  orders,
  orderPhotos = [],
  favoritesCount,
  favoritesLimit,
  latestFavorites = [],
  name,
  phone,
  delivery,
  plusActive,
  tryOnPath,
}: AccountOverviewProps) {
  return (
    <>
      {phone === null && (
        <p className={styles.banner}>
          <span>{t.phoneBanner}</span>
          <Link
            to={accountPath("details", "personal")}
            className={styles.bannerLink}
          >
            {t.phoneBannerAdd}
          </Link>
        </p>
      )}
      <div className={styles.grid}>
        <section className={styles.favorites} aria-labelledby="account-orders">
          <h2 id="account-orders" className={styles.favoritesTitle}>
            {t.lastOrderTitle}
          </h2>
          <LastOrder orders={orders} photos={orderPhotos} />
        </section>

        <section
          className={styles.favorites}
          aria-labelledby="account-favorites"
        >
          <h2 id="account-favorites" className={styles.favoritesTitle}>
            {t.favoritesCount(favoritesCount, favoritesLimit)}
          </h2>
          {latestFavorites.length === 0 ? (
            <>
              <p className={styles.count}>{t.favoritesEmpty}</p>
              <CardLink to="/feed">{t.toFeed}</CardLink>
            </>
          ) : (
            <>
              <ul className={styles.thumbs}>
                {latestFavorites.map((item) => (
                  <li key={item.id} className={styles.thumb}>
                    <img src={item.photoUrl} alt={item.name} loading="lazy" />
                  </li>
                ))}
              </ul>
              <CardLink to="/favorites">{t.allFavorites}</CardLink>
            </>
          )}
        </section>

        <section className={styles.favorites} aria-labelledby="account-data">
          <h2 id="account-data" className={styles.favoritesTitle}>
            {t.myDataTitle}
          </h2>
          <dl className={styles.personal}>
            <DataRow label={t.nameLabel} value={{ text: name }} />
            <DataRow label={t.phoneShortLabel} value={phone} edit="personal" />
            <DataRow label={t.deliveryLabel} value={delivery} edit="delivery" />
          </dl>
        </section>

        {plusActive !== null && (
          <section
            className={`${styles.favorites} ${plusActive ? styles.plusActive : ""}`}
            aria-labelledby="account-plus"
          >
            <h2 id="account-plus" className={styles.plusTitle}>
              {plusActive ? t.plusActiveTitle : t.plusBadge}
            </h2>
            <p className={styles.plusText}>{t.plusText}</p>
            <Link
              to={plusActive ? tryOnPath : "/plus"}
              className={styles.plusButton}
            >
              {plusActive ? t.plusTryOn : t.plusTry}
            </Link>
          </section>
        )}
      </div>
    </>
  );
}

function CardLink({ to, children }: { to: string; children: ReactNode }) {
  return (
    <Link to={to} className={styles.cardLink}>
      {children}
      <span aria-hidden="true"> →</span>
    </Link>
  );
}

function LastOrder({
  orders,
  photos,
}: {
  orders: AccountOrders;
  photos: readonly string[];
}) {
  if (orders === "loading") {
    return (
      <p className={styles.count} role="status">
        {t.loading}
      </p>
    );
  }
  if (orders === "error") {
    return (
      <p className={styles.error} role="alert">
        {t.ordersFailed}
      </p>
    );
  }
  const order = orders === "off" ? undefined : orders[0];
  if (order === undefined) {
    return (
      <>
        <p className={styles.count}>{t.noOrders}</p>
        <CardLink to="/feed">{t.toFeed}</CardLink>
      </>
    );
  }
  const step = orderStep(order);
  return (
    <>
      <div className={styles.order}>
        {photos.length > 0 && (
          <ul className={styles.orderPhotos}>
            {photos.map((url, index) => (
              <li key={index}>
                <img src={url} alt="" loading="lazy" />
              </li>
            ))}
          </ul>
        )}
        <div className={styles.orderBody}>
          <p className={styles.orderHead}>
            <span className={styles.orderNumber}>
              {t.orderNumber(order.number)}
            </span>
            <strong className={styles.orderTotal}>
              {formatPrice(order.totalUah)}
            </strong>
          </p>
          <p className={styles.orderMeta}>
            {[
              ...new Set(order.brands.map((brand) => brand.brandName)),
              myOrdersTexts.items(order.itemCount),
            ].join(" · ")}
          </p>
          <p className={styles.orderStatus} data-step={step}>
            {orderStatus(order)}
          </p>
          {/* Paid (or paid on delivery) needs no words; the rest does. */}
          {order.brands.length > 0 &&
            order.paymentStatus !== "PAID" &&
            order.paymentStatus !== "COD" && (
              <p className={styles.orderMeta}>
                {orderStatusTexts.payment[order.paymentStatus]}
              </p>
            )}
        </div>
      </div>
      {step > 0 && (
        <ol className={styles.steps} aria-label={t.orderStepsLabel}>
          {t.orderSteps.map((text, index) => (
            <li
              key={text}
              className={styles.step}
              data-done={index < step}
              aria-current={index === step - 1 ? "step" : undefined}
            >
              {text}
            </li>
          ))}
        </ol>
      )}
      <CardLink to={`/account/orders/${encodeURIComponent(order.number)}`}>
        {t.trackOrder}
      </CardLink>
    </>
  );
}

function DataRow({
  label,
  value,
  edit,
}: {
  label: string;
  value: AccountValue;
  edit?: AccountEdit;
}) {
  return (
    <div>
      <dt>{label}</dt>
      <dd>
        {value === null ? (
          <Link
            to={accountPath("details", edit)}
            className={styles.add}
            aria-label={t.addLabel(label)}
          >
            {t.add}
          </Link>
        ) : value === "loading" ? (
          "…"
        ) : value === "error" ? (
          "—"
        ) : (
          value.text
        )}
      </dd>
    </div>
  );
}
