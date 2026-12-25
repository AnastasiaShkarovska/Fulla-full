import { useEffect, useState, type KeyboardEvent, type ReactNode } from "react";
import { useQuery } from "@tanstack/react-query";
import { Link, useLocation, useNavigate, useSearchParams } from "react-router";
import type { BuyerMe } from "../../api/types";
import {
  ACCOUNT_TABS,
  accountEditOf,
  accountPath,
  accountTabAfterKey,
  accountTabOf,
  type AccountTab,
} from "../../shared/accountTabs";
import { useAppConfig, usePlatformDiscounts } from "../../shared/appConfig";
import { useAvatarItems } from "../../shared/avatar/useAvatarItems";
import { useBonuses } from "../../shared/bonuses";
import { BuyerAvatar } from "../../shared/BuyerAvatar/BuyerAvatar";
import { useBuyerSession } from "../../shared/buyerSession";
import { ConfirmDialog } from "../../shared/ConfirmDialog";
import { deliveryText } from "../../shared/delivery/deliveryForm";
import { useDocumentTitle } from "../../shared/documentTitle";
import { errorMessage } from "../../shared/errors";
import { favoritesLimitFor } from "../../shared/favoritesLimit";
import { buyerProfileTexts as t, questionTexts } from "../../shared/messages";
import { usePlus } from "../../shared/plus/plusApi";
import {
  favoriteList,
  useProductList,
  type SavedProduct,
} from "../../shared/productLists";
import questionStyles from "../../shared/questions/Questions.module.css";
import { useMyQuestionsUnread } from "../../shared/questions/useQuestionsBadge";
import { useVocativeName } from "../../shared/vocative";
import { useBuyerLogout, type AccountLocationState } from "../buyer-auth/api";
import { getMyOrder, getMyOrders } from "../orders/api";
import { MyOrdersPanel } from "../orders/MyOrdersPage";
import { MyQuestionsPanel } from "../questions/MyQuestionsPage";
import { ReturnsPanel } from "../returns/ReturnsPage";
import { AccountDetails } from "./AccountDetails";
import {
  AccountOverview,
  type AccountOrders,
  type AccountValue,
  type FavoriteThumb,
} from "./AccountOverview";
import styles from "./AccountPage.module.css";
import { useDeliveryProfile } from "../../shared/delivery/deliveryProfileApi";

/** How many photos «Вподобане» and «Останнє замовлення» show. */
const FAVORITE_THUMBS = 4;
const ORDER_THUMBS = 3;

const tabId = (tab: AccountTab) => `account-tab-${tab}`;
const PANEL_ID = "account-panel";

/**
 * /account: the logged-in buyer's cabinet (US-03), behind RequireBuyer: a short header with
 * three numbers, then the tabs «Огляд» | «Замовлення» | «Повернення» | «Питання» | «Дані»
 * (?tab=…). After logout the home page opens and the local «Вподобане» is empty.
 */
export function AccountPage() {
  const { buyer } = useBuyerSession();
  const favorites = useProductList(favoriteList);
  const avatar = useAvatarItems();
  const location = useLocation();
  const navigate = useNavigate();
  const [params, setParams] = useSearchParams();
  const logout = useBuyerLogout();
  const plus = usePlus();
  const orders = useAccountOrders();
  const bonuses = useBonuses();
  const platformDiscounts = usePlatformDiscounts();
  const questionsUnread = useMyQuestionsUnread();
  const [confirming, setConfirming] = useState(false);
  const greetingName = useVocativeName(buyer?.name ?? "");
  const tab = accountTabOf(params);
  const hasUnread = questionsUnread > 0;
  const skipped =
    (location.state as AccountLocationState | null)?.skippedFavorites ?? 0;

  useDocumentTitle(t.pageTitle);

  // The chosen tab is in sight in the phone's scrolling row, also when a link opened it.
  useEffect(() => {
    document
      .getElementById(tabId(tab))
      ?.scrollIntoView({ block: "nearest", inline: "nearest" });
    // The badge of «Питання» arrives later and moves the tabs after it.
  }, [tab, hasUnread]);
  // «Приміряти зараз» without a photo leads to the photo's card (#try-on-photo).
  const anchor = location.hash.slice(1);
  useEffect(() => {
    if (anchor !== "") document.getElementById(anchor)?.scrollIntoView();
  }, [tab, anchor]);

  if (buyer === null) return null;

  const favoritesLimit = favoritesLimitFor(true, buyer.favoritesLimit).limit;
  return (
    <>
      <AccountView
        buyer={buyer}
        greetingName={greetingName}
        avatarItems={avatar.items}
        hedgehogName={avatar.hedgehogName}
        plusActive={plus.status?.active === true}
        favoritesCount={favorites.length}
        ordersCount={ordersCount(orders)}
        bonusesUah={
          platformDiscounts ? (bonuses.query.data?.balanceUah ?? null) : "soon"
        }
        questionsUnread={questionsUnread}
        tab={tab}
        onTab={(next) => void navigate(accountPath(next), { replace: true })}
        notice={
          skipped > 0 ? t.favoritesSkipped(skipped, favoritesLimit) : null
        }
        busy={logout.isPending}
        error={logout.isError ? errorMessage(logout.error) : null}
        onLogout={() => setConfirming(true)}
      >
        {tab === "overview" && (
          <OverviewPanel
            buyer={buyer}
            orders={orders}
            favorites={favorites}
            favoritesLimit={favoritesLimit}
            plusActive={plus.status === null ? null : plus.status.active}
            hasTryOnPhoto={Boolean(plus.status?.tryOnPhotoUploadedAt)}
          />
        )}
        {tab === "orders" && <MyOrdersPanel />}
        {tab === "returns" && <ReturnsPanel />}
        {tab === "questions" && <MyQuestionsPanel />}
        {tab === "details" && (
          <AccountDetails
            buyer={buyer}
            edit={accountEditOf(params)}
            onEditClosed={() =>
              setParams({ tab: "details" }, { replace: true })
            }
          />
        )}
      </AccountView>
      <ConfirmDialog
        open={confirming}
        title={t.logoutConfirmTitle}
        confirmLabel={t.logoutConfirm}
        cancelLabel={t.logoutCancel}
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

/** The buyer's orders; "off" without checkout on the platform (the API answers only with it). */
function useAccountOrders(): AccountOrders {
  const config = useAppConfig();
  const enabled = config.data?.checkoutEnabled === true;
  const orders = useQuery({
    queryKey: ["my-orders"],
    queryFn: getMyOrders,
    enabled,
  });
  if (config.isPending) return "loading";
  if (!enabled) return "off";
  if (orders.isError && orders.data === undefined) return "error";
  return orders.data ?? "loading";
}

/** null = not known (loading, a failed load): «—», never a false 0. */
function ordersCount(orders: AccountOrders): number | null {
  if (orders === "off") return 0;
  return typeof orders === "string" ? null : orders.length;
}

/** The last liked products, newest first (the list keeps them in the order they were added). */
function latestFavorites(
  items: readonly SavedProduct[],
): readonly FavoriteThumb[] {
  return items.slice(-FAVORITE_THUMBS).reverse();
}

function OverviewPanel({
  buyer,
  orders,
  favorites,
  favoritesLimit,
  plusActive,
  hasTryOnPhoto,
}: {
  buyer: BuyerMe;
  orders: AccountOrders;
  favorites: readonly SavedProduct[];
  favoritesLimit: number;
  plusActive: boolean | null;
  hasTryOnPhoto: boolean;
}) {
  const profile = useDeliveryProfile();
  // The list of orders has no photos: they come with the latest order itself.
  const latest = typeof orders === "string" ? undefined : orders[0]?.number;
  const details = useQuery({
    queryKey: ["my-orders", latest],
    queryFn: () => getMyOrder(latest ?? ""),
    enabled: latest !== undefined,
  });
  const photos = (details.data?.brandOrders ?? [])
    .flatMap((part) => part.items ?? [])
    .flatMap((item) => (item.photoUrl ? [item.photoUrl] : []))
    .slice(0, ORDER_THUMBS);

  const missing: AccountValue =
    profile.data !== undefined ? null : profile.isError ? "error" : "loading";
  // The courier calls the recipient's phone of «Доставка», so that one counts too.
  const phone = buyer.phone ?? profile.data?.phone ?? null;
  return (
    <AccountOverview
      orders={orders}
      orderPhotos={photos}
      favoritesCount={favorites.length}
      favoritesLimit={favoritesLimit}
      latestFavorites={latestFavorites(favorites)}
      name={buyer.name}
      phone={
        phone !== null ? { text: phone } : missing === "error" ? null : missing
      }
      delivery={profile.data ? { text: deliveryText(profile.data) } : missing}
      plusActive={plusActive}
      tryOnPath={
        hasTryOnPhoto ? "/feed" : `${accountPath("details")}#try-on-photo`
      }
    />
  );
}

interface AccountViewProps {
  buyer: BuyerMe;
  /** The name in the greeting: the vocative (shared/vocative.ts); the name as is by default. */
  greetingName?: string;
  /** What the hedgehog wears (ADR-0023); none = the plain hedgehog. */
  avatarItems?: readonly string[];
  /** The hedgehog's name: the avatar's tooltip; null = none. */
  hedgehogName?: string | null;
  plusActive?: boolean;
  favoritesCount: number;
  /** null = not known: «—». */
  ordersCount?: number | null;
  /** "soon" = FULLA's own discounts are off (ADR-0033): «скоро»; null = not known: «—». */
  bonusesUah?: number | "soon" | null;
  /** «Питання» (ADR-0035): brand answers not opened yet. */
  questionsUnread?: number;
  tab?: AccountTab;
  onTab?: (tab: AccountTab) => void;
  /** Over the tab's content, e.g. products that did not fit into «Вподобане» after login. */
  notice?: string | null;
  busy: boolean;
  error: string | null;
  onLogout: () => void;
  /** The content of the chosen tab. */
  children?: ReactNode;
}

/** Hook-free frame of /account (rendered by the tests without a DOM): the header and the tabs. */
export function AccountView({
  buyer,
  greetingName = buyer.name,
  avatarItems = [],
  hedgehogName = null,
  plusActive = false,
  favoritesCount,
  ordersCount = 0,
  bonusesUah = "soon",
  questionsUnread = 0,
  tab = "overview",
  onTab = () => {},
  notice = null,
  busy,
  error,
  onLogout,
  children,
}: AccountViewProps) {
  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    const next = accountTabAfterKey(event.key, tab);
    if (next === null) return;
    event.preventDefault();
    onTab(next);
    document.getElementById(tabId(next))?.focus();
  };
  return (
    <section
      className={`${styles.dashboard} ${styles.accountHome}`}
      aria-labelledby="account-title"
    >
      <header className={styles.head}>
        <div className={styles.who}>
          <Link
            to="/account/hedgehog"
            className={styles.avatarLink}
            aria-label={t.openWardrobe}
            title={hedgehogName ?? t.openWardrobe}
          >
            <BuyerAvatar size={44} items={avatarItems} />
          </Link>
          <div className={styles.whoText}>
            <div className={styles.helloRow}>
              <h1 id="account-title" className={styles.hello}>
                {t.greeting(greetingName)}
              </h1>
              {plusActive && (
                <Link to="/plus" className={styles.plusBadge}>
                  {t.plusBadge}
                </Link>
              )}
            </div>
            <p className={styles.contact}>{buyer.email ?? buyer.phone}</p>
          </div>
        </div>
        <ul className={styles.stats} aria-label={t.statsLabel}>
          <Stat
            to="/favorites"
            value={String(favoritesCount)}
            text={t.statFavorites(favoritesCount)}
          />
          <Stat
            to={accountPath("orders")}
            value={ordersCount === null ? "—" : String(ordersCount)}
            text={t.statOrders(ordersCount ?? 0)}
          />
          <Stat
            to="/info/bonuses"
            value={
              bonusesUah === null
                ? "—"
                : bonusesUah === "soon"
                  ? t.bonusesSoon
                  : t.bonusesValue(bonusesUah)
            }
            text={t.statBonuses}
          />
        </ul>
      </header>

      <div className={styles.tabRow}>
        <div
          role="tablist"
          aria-label={t.tabsLabel}
          className={styles.tabs}
          onKeyDown={onKeyDown}
        >
          {ACCOUNT_TABS.map((item) => {
            const selected = item === tab;
            return (
              <button
                key={item}
                id={tabId(item)}
                type="button"
                role="tab"
                aria-selected={selected}
                aria-controls={selected ? PANEL_ID : undefined}
                tabIndex={selected ? 0 : -1}
                className={styles.tab}
                onClick={() => onTab(item)}
              >
                {t.tabs[item]}
                {item === "questions" && questionsUnread > 0 && (
                  <span
                    className={questionStyles.badge}
                    aria-label={questionTexts.newAnswers(questionsUnread)}
                  >
                    {questionsUnread > 99 ? "99+" : questionsUnread}
                  </span>
                )}
              </button>
            );
          })}
        </div>
        <button
          type="button"
          className={styles.logout}
          onClick={onLogout}
          disabled={busy}
        >
          {busy ? t.loggingOut : t.logout}
        </button>
      </div>

      {error !== null && (
        <p className={styles.error} role="alert">
          {error}
        </p>
      )}
      {notice !== null && (
        <p className={styles.notice} role="status">
          {notice}
        </p>
      )}
      <div
        id={PANEL_ID}
        role="tabpanel"
        aria-labelledby={tabId(tab)}
        className={styles.panel}
      >
        {children}
      </div>
    </section>
  );
}

/** One number of the header, a link to what it counts. */
function Stat({
  to,
  value,
  text,
}: {
  to: string;
  value: string;
  text: string;
}) {
  return (
    <li>
      <Link to={to} className={styles.stat}>
        <strong className={styles.statValue}>{value}</strong>{" "}
        <span className={styles.statText}>{text}</span>
      </Link>
    </li>
  );
}
