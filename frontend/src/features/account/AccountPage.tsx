import { useState, type ReactNode } from "react";
import { useQuery } from "@tanstack/react-query";
import { Link, useLocation, useNavigate } from "react-router";
import type { BuyerMe, OrderSummary } from "../../api/types";
import { useAppConfig } from "../../shared/appConfig";
import { usePlus } from "../../shared/plus/plusApi";
import { getMyOrders } from "../orders/api";
import { BuyerAvatar } from "../../shared/BuyerAvatar/BuyerAvatar";
import { useAvatarItems } from "../../shared/avatar/useAvatarItems";
import { useBuyerSession } from "../../shared/buyerSession";
import { ConfirmDialog } from "../../shared/ConfirmDialog";
import { errorMessage } from "../../shared/errors";
import { favoritesLimitFor } from "../../shared/favoritesLimit";
import { useDocumentTitle } from "../../shared/documentTitle";
import { useVocativeName } from "../../shared/vocative";
import { ageFromBirthDate, knownBirthDate } from "../../shared/validation";
import {
  buyerProfileTexts as t,
  orderStatusTexts,
  plusTexts,
  questionTexts,
  returnsTexts,
} from "../../shared/messages";
import {
  HangerIcon,
  HeartIcon,
  OrdersIcon,
  ParcelIcon,
  PencilIcon,
  MessageIcon,
  ReturnIcon,
  UserIcon,
} from "../../shared/icons";
import { useMyQuestionsUnread } from "../../shared/questions/useQuestionsBadge";
import questionStyles from "../../shared/questions/Questions.module.css";
import {
  favoriteList,
  useProductList,
  type SavedProduct,
} from "../../shared/productLists";
import { useBuyerLogout, type AccountLocationState } from "../buyer-auth/api";
import styles from "./AccountPage.module.css";
import { DeliveryProfileBlock } from "./DeliveryProfileBlock";
import { MeasurementsAccountBlock } from "./MeasurementsAccountBlock";
import { PlusAccountBlock } from "./PlusAccountBlock";
import { StyleAccountBlock } from "./StyleAccountBlock";

/**
 * /account: the logged-in buyer's cabinet (US-03). Reached only through RequireBuyer. The
 * profile card (hedgehog, «Привіт, <імʼя>!», the email, FULLA+, the menu of sections, «Вийти»
 * behind a confirmation) and the cards. After logout the home page opens and the local
 * «Вподобане» is empty.
 */
export function AccountPage() {
  const { buyer } = useBuyerSession();
  const favorites = useProductList(favoriteList);
  const avatar = useAvatarItems();
  const location = useLocation();
  const navigate = useNavigate();
  const logout = useBuyerLogout();
  const plus = usePlus();
  const orders = useAccountOrders();
  const questionsUnread = useMyQuestionsUnread();
  const [confirming, setConfirming] = useState(false);
  const greetingName = useVocativeName(buyer?.name ?? "");
  const skipped =
    (location.state as AccountLocationState | null)?.skippedFavorites ?? 0;

  useDocumentTitle(t.pageTitle);

  if (buyer === null) return null;

  return (
    <>
      <AccountView
        buyer={buyer}
        greetingName={greetingName}
        favoritesCount={favorites.length}
        latestFavorites={latestFavorites(favorites)}
        skipped={skipped}
        busy={logout.isPending}
        error={logout.isError ? errorMessage(logout.error) : null}
        onLogout={() => setConfirming(true)}
        avatarItems={avatar.items}
        hedgehogName={avatar.hedgehogName}
        plusActive={plus.status === null ? null : plus.status.active}
        orders={orders}
        questionsUnread={questionsUnread}
        activeSection={location.hash}
        delivery={<DeliveryProfileBlock initialBuyerName={buyer.name} />}
        plus={<PlusAccountBlock photoOnly />}
        style={<StyleAccountBlock />}
        measurements={<MeasurementsAccountBlock />}
      />
      <ConfirmDialog
        open={confirming}
        title={t.logoutConfirmTitle}
        confirmLabel={t.logoutConfirm}
        cancelLabel={t.logoutCancel}
        cancelTone="gold"
        onCancel={() => setConfirming(false)}
        onConfirm={() => {
          setConfirming(false);
          logout.mutate(undefined, {
            onSuccess: () => void navigate("/", { replace: true }),
          });
        }}
      />
    </>
  );
}

/**
 * «Мої замовлення» for the card: null while checkout is off (the orders API answers only then,
 * as on /account/orders) or after a failed load, so the card is not shown; "loading" first.
 */
function useAccountOrders(): AccountOrders {
  const config = useAppConfig();
  const enabled = config.data?.checkoutEnabled === true;
  const orders = useQuery({
    queryKey: ["my-orders"],
    queryFn: getMyOrders,
    enabled,
  });
  if (!enabled || orders.isError) return null;
  return orders.data ?? "loading";
}

/** The last liked products, newest first (the list keeps them in the order they were added). */
function latestFavorites(
  items: readonly SavedProduct[],
): readonly FavoriteThumb[] {
  return items.slice(-THUMBS).reverse();
}

/** How many photos the «Вподобане» card shows. */
const THUMBS = 4;

type FavoriteThumb = Pick<SavedProduct, "id" | "name" | "photoUrl">;

/** null = no card; "loading" = the card says «Завантаження…». */
export type AccountOrders = readonly OrderSummary[] | "loading" | null;

/** The anchors of the cards the profile menu scrolls to. */
const SECTION_IDS = {
  profile: "account-personal-card",
  delivery: "account-delivery-card",
} as const;

interface AccountViewProps {
  buyer: BuyerMe;
  /** The name in the greeting: the vocative (shared/vocative.ts); the name as is by default. */
  greetingName?: string;
  favoritesCount: number;
  /** Up to 4 last liked products, newest first: the photos of the «Вподобане» card. */
  latestFavorites?: readonly FavoriteThumb[];
  /** Products of the guest «Вподобане» that did not fit after login (0 = no message). */
  skipped: number;
  busy: boolean;
  error: string | null;
  onLogout: () => void;
  /** What the hedgehog wears (ADR-0023); none = the plain hedgehog. */
  avatarItems?: readonly string[];
  /** The hedgehog's name, under the avatar; null = none. */
  hedgehogName?: string | null;
  /** FULLA+ is on (the gold label and the card); null = not known: no label, no card. */
  plusActive?: boolean | null;
  /** «Мої замовлення» card (null: not shown). */
  orders?: AccountOrders;
  /** «Мої питання» (ADR-0035): brand answers not opened yet. */
  questionsUnread?: number;
  /** location.hash: the menu item of that card is the active one («Профіль» by default). */
  activeSection?: string;
  /** «Дані для доставки», beside «Особисті дані». */
  delivery?: ReactNode;
  /** «Мої мірки» («Пошиття під мірки», api.md §2.8). */
  measurements?: ReactNode;
  /** «Фото для примірки» (ADR-0030), beside «Твій стиль». */
  plus?: ReactNode;
  /** «Твій стиль»: the hint and «Налаштувати» (StyleAccountBlock). */
  style?: ReactNode;
}

/**
 * Hook-free markup of /account (rendered by the tests without a DOM). Laptop: the profile card
 * on the left (sticky), «Мій кабінет» and the cards on the right — «Особисті дані» | «Дані для
 * доставки», then «Вподобане» | «Мої замовлення» | FULLA+, then the other blocks. Phone and
 * tablet: one column, the profile card first.
 */
export function AccountView({
  buyer,
  greetingName = buyer.name,
  favoritesCount,
  latestFavorites = [],
  skipped,
  busy,
  error,
  onLogout,
  avatarItems = [],
  hedgehogName = null,
  plusActive = null,
  orders = null,
  questionsUnread = 0,
  activeSection = "",
  delivery = null,
  measurements = null,
  plus = null,
  style = null,
}: AccountViewProps) {
  // 120, or 220 with FULLA+ (GET /api/buyer/me favoritesLimit).
  const favoritesLimit = favoritesLimitFor(true, buyer.favoritesLimit).limit;
  const active =
    activeSection === `#${SECTION_IDS.delivery}` ? "delivery" : "profile";
  return (
    <section
      className={`${styles.dashboard} ${styles.accountHome}`}
      aria-labelledby="account-title"
    >
      <aside className={styles.profileCard}>
        {/* The wardrobe link is a badge on the avatar's top-left edge (spikes only, the face
            looks right), so it never covers the face. */}
        <div className={styles.avatarBox}>
          {/* The whole circle (hedgehog and every worn layer) opens the wardrobe too. A sibling
              of the hanger, not its parent: links never nest, so one click = one navigation. */}
          <Link
            to="/account/hedgehog"
            className={styles.avatarLink}
            aria-label={t.openWardrobe}
          >
            <BuyerAvatar size={120} items={avatarItems} />
          </Link>
          <Link
            to="/account/hedgehog"
            className={styles.wardrobe}
            aria-label={t.wardrobe}
            title={t.wardrobe}
          >
            <HangerIcon className={styles.wardrobeIcon} />
          </Link>
        </div>
        {hedgehogName !== null && (
          <p className={styles.hedgehogName}>{hedgehogName}</p>
        )}
        {/* Not a heading: the page's h1 «Мій кабінет» comes after this card. */}
        <p className={styles.hello}>{t.hello(greetingName)}</p>
        <p className={styles.contact}>{buyer.email ?? buyer.phone}</p>
        {plusActive === true && (
          <span className={styles.plusBadge}>{t.plusBadgeActive}</span>
        )}
        {plusActive === false && (
          <Link to="/plus" className={styles.plusBadge}>
            {t.plusGet}
          </Link>
        )}

        <nav className={styles.sections} aria-label={t.sectionsNav}>
          <ul className={styles.sectionList}>
            <SectionLink
              href={`#${SECTION_IDS.profile}`}
              icon={<UserIcon />}
              text={t.navProfile}
              current={active === "profile"}
            />
            {orders !== null && (
              <SectionLink
                to="/account/orders"
                icon={<OrdersIcon />}
                text={t.navOrders}
              />
            )}
            {orders !== null && (
              <SectionLink
                to="/returns"
                icon={<ReturnIcon />}
                text={returnsTexts.menu}
              />
            )}
            <SectionLink
              to="/questions"
              icon={<MessageIcon />}
              text={questionTexts.menu}
              count={questionsUnread}
              countLabel={questionTexts.newAnswers(questionsUnread)}
            />
            <SectionLink
              to="/favorites"
              icon={<HeartIcon />}
              text={t.navFavorites}
            />
            {delivery !== null && (
              <SectionLink
                href={`#${SECTION_IDS.delivery}`}
                icon={<ParcelIcon />}
                text={t.navDelivery}
                current={active === "delivery"}
              />
            )}
          </ul>
        </nav>

        <button
          type="button"
          className={styles.secondary}
          onClick={onLogout}
          disabled={busy}
        >
          {busy ? t.loggingOut : t.logout}
        </button>
        {error !== null && (
          <p className={styles.error} role="alert">
            {error}
          </p>
        )}
      </aside>

      <div className={styles.main}>
        <h1 id="account-title" className={styles.pageHeading}>
          {t.accountHeading}
        </h1>

        {skipped > 0 && (
          <p className={styles.notice} role="status">
            {t.favoritesSkipped(skipped, favoritesLimit)}
          </p>
        )}

        <div className={styles.rowTwo}>
          <section
            id={SECTION_IDS.profile}
            className={styles.favorites}
            aria-labelledby="account-personal"
          >
            <div className={styles.cardHead}>
              <h2 id="account-personal" className={styles.favoritesTitle}>
                {t.personalTitle}
              </h2>
              <Link to="/account/profile" className={styles.editLink}>
                <PencilIcon className={styles.editIcon} />
                <span>{t.edit}</span>
              </Link>
            </div>
            <dl className={styles.personal}>
              <div>
                <dt>{t.nameLabel}</dt>
                <dd>{buyer.name}</dd>
              </div>
              {/* Every field is shown; an empty one says «Не вказано», so the buyer sees it
                  can be added. */}
              <PersonalField label={t.emailLabel} value={buyer.email} />
              <PersonalField label={t.phoneShortLabel} value={buyer.phone} />
              <PersonalField
                label={t.ageLabel}
                value={ageText(buyer.birthDate)}
              />
            </dl>
          </section>
          {delivery !== null && (
            <div id={SECTION_IDS.delivery} className={styles.cell}>
              {delivery}
            </div>
          )}
        </div>

        <div className={styles.rowThree}>
          <section
            className={styles.favorites}
            aria-labelledby="account-favorites"
          >
            <div className={styles.cardHead}>
              <h2 id="account-favorites" className={styles.favoritesTitle}>
                {t.favoritesTitle}
              </h2>
            </div>
            <p className={styles.bigCount}>
              <span className={styles.bigNumber}>{favoritesCount}</span>{" "}
              <span className={styles.of}>{t.favoritesOf(favoritesLimit)}</span>
            </p>
            {latestFavorites.length > 0 && (
              <ul className={styles.thumbs}>
                {latestFavorites.map((item) => (
                  <li key={item.id} className={styles.thumb}>
                    <img src={item.photoUrl} alt={item.name} loading="lazy" />
                  </li>
                ))}
              </ul>
            )}
            <Link to="/favorites" className={styles.cardLink}>
              {t.toFavorites}
              <span aria-hidden="true"> →</span>
            </Link>
          </section>

          {orders !== null && <OrdersCard orders={orders} />}

          {plusActive !== null && <PlusCard active={plusActive} />}
        </div>

        {(plus !== null || style !== null || measurements !== null) && (
          <div className={styles.rowStack}>
            {style}
            {measurements}
            {plus}
          </div>
        )}
      </div>
    </section>
  );
}

/** A line of the profile card's menu: an anchor to a card on the page, or a link to a page. */
function SectionLink({
  href,
  to,
  icon,
  text,
  current = false,
  count = 0,
  countLabel,
}: {
  href?: string;
  to?: string;
  icon: ReactNode;
  text: string;
  current?: boolean;
  /** A green badge after the text (0: none), read out as `countLabel`. */
  count?: number;
  countLabel?: string;
}) {
  const content = (
    <>
      <span className={styles.sectionIcon} aria-hidden="true">
        {icon}
      </span>
      {text}
      {count > 0 && (
        <span className={questionStyles.badge} aria-label={countLabel}>
          {count > 99 ? "99+" : count}
        </span>
      )}
    </>
  );
  return (
    <li>
      {to !== undefined ? (
        <Link to={to} className={styles.sectionLink}>
          {content}
        </Link>
      ) : (
        <a
          href={href}
          className={styles.sectionLink}
          aria-current={current ? "location" : undefined}
        >
          {content}
        </a>
      )}
    </li>
  );
}

/** «Мої замовлення»: how many, the status of the latest one, «Усі замовлення →». */
function OrdersCard({ orders }: { orders: Exclude<AccountOrders, null> }) {
  const latest = orders === "loading" ? undefined : orders[0];
  return (
    <section className={styles.favorites} aria-labelledby="account-orders">
      <div className={styles.cardHead}>
        <h2 id="account-orders" className={styles.favoritesTitle}>
          {t.ordersTitle}
        </h2>
      </div>
      {orders === "loading" ? (
        <p className={styles.count} role="status">
          {t.loading}
        </p>
      ) : latest === undefined ? (
        <>
          <p className={styles.count}>{t.ordersEmpty}</p>
          <Link to="/" className={styles.cardLink}>
            {t.toCatalog}
            <span aria-hidden="true"> →</span>
          </Link>
        </>
      ) : (
        <>
          <p className={styles.bigCount}>
            <span className={styles.bigNumber}>{orders.length}</span>{" "}
            <span className={styles.of}>{t.ordersWord(orders.length)}</span>
          </p>
          <p className={styles.count}>{t.ordersLast(orderStatus(latest))}</p>
          <Link to="/account/orders" className={styles.cardLink}>
            {t.allOrders}
            <span aria-hidden="true"> →</span>
          </Link>
        </>
      )}
    </section>
  );
}

/**
 * The status of an order for one line: its brands' status when they agree («Відправлено»),
 * else each brand's, in order («Відправлено · Підтверджено»).
 */
export function orderStatus(order: OrderSummary): string {
  const statuses = [...new Set(order.brands.map((brand) => brand.status))];
  if (statuses.length === 0) {
    return orderStatusTexts.payment[order.paymentStatus];
  }
  return statuses.map((status) => orderStatusTexts.brand[status]).join(" · ");
}

/** FULLA+: cream with the gold frame; the status, the main benefits, «Керувати →» (/plus). */
function PlusCard({ active }: { active: boolean }) {
  return (
    <section
      className={`${styles.favorites} ${styles.plusCard}`}
      aria-labelledby="account-plus"
    >
      <div className={styles.cardHead}>
        <h2 id="account-plus" className={styles.favoritesTitle}>
          {plusTexts.accountTitle}
        </h2>
      </div>
      <p className={styles.plusStatus}>
        {active ? plusTexts.active : plusTexts.accountInactive}
      </p>
      <ul className={styles.benefits}>
        {plusTexts.benefits.slice(0, 3).map((benefit) => (
          <li key={benefit.title}>{benefit.title}</li>
        ))}
      </ul>
      <Link to="/plus" className={styles.cardLink}>
        {active ? t.plusManage : plusTexts.subscribeCta}
        <span aria-hidden="true"> →</span>
      </Link>
    </section>
  );
}

/** One line of «Особисті дані»: the value, or a muted «Не вказано» when there is none. */
function PersonalField({
  label,
  value,
}: {
  label: string;
  value: string | null;
}) {
  return (
    <div>
      <dt>{label}</dt>
      {value === null || value === "" ? (
        <dd className={styles.notSet}>{t.notSet}</dd>
      ) : (
        <dd>{value}</dd>
      )}
    </div>
  );
}

/**
 * «24 роки» from the full date of birth (ADR-0027), or null («Не вказано») when it is missing or
 * not a real date.
 */
function ageText(birthDate: unknown): string | null {
  const date = knownBirthDate(birthDate);
  return date === null ? null : t.age(ageFromBirthDate(date));
}
