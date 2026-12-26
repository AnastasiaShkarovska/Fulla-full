import { QueryClientContext } from "@tanstack/react-query";
import {
  useContext,
  useEffect,
  useId,
  useRef,
  useState,
  type ReactNode,
  type Ref,
  type SyntheticEvent,
} from "react";
import { createPortal } from "react-dom";
import { Link, useLocation, useNavigate } from "react-router";
import logoPng from "../../assets/brand/fulla-logo.png";
import { infoPath } from "../../features/info/InfoPage";
import { useCheckoutEnabled, usePlatformDiscounts } from "../appConfig";
import { useAvatarItems } from "../avatar/useAvatarItems";
import { BuyerAvatar } from "../BuyerAvatar/BuyerAvatar";
import { useBuyerSession } from "../buyerSession";
import { useCartCount } from "../cart/cartApi";
import { requestCatalogMenu } from "../catalogMenu";
import { openPageFilters, useHeaderFiltersState } from "../headerFilters";
import { OPEN_FILTERS_STATE } from "../resultsScroll";
import { saveCitySelection, useCitySelection } from "../cities";
import { CityPicker } from "../CityPicker";
import {
  AppleIcon,
  CartIcon,
  BurgerIcon,
  CatalogHangerIcon,
  CloseIcon,
  CoinIcon,
  FiltersIcon,
  DressIcon,
  GiftIcon,
  HeartIcon,
  OrdersIcon,
  ParcelIcon,
  PinIcon,
  PercentIcon,
  PlayStoreIcon,
  MegaphoneIcon,
  MessageIcon,
  ReturnIcon,
  SparkleIcon,
  StoreIcon,
} from "../icons";
import {
  buyerProfileTexts,
  certificateTexts,
  discountTexts,
  eventsTexts,
  filtersBarTexts,
  INFO_MENU_SLUGS,
  infoTexts,
  questionTexts,
  returnsTexts,
  sideMenuTexts as t,
  type InfoSlug,
} from "../messages";
import { ADVERTISE_PATH } from "../../features/advertise/advertisePath";
import { EVENTS_PATH } from "../../features/events/eventsPath";
import { SELL_PATH } from "../../features/sell/sellPath";
import { CERTIFICATE_PATH } from "../../features/certificate/certificatePath";
import { useBonuses } from "../bonuses";
import { useMyQuestionsUnread } from "../questions/useQuestionsBadge";
import { SALES_PATH, useSalesCount } from "../salesSummary";
import { isBackdropClick, lockPageScroll, openModal } from "../modalControl";
import { usePlus } from "../plus/plusApi";
import { favoriteList, useProductList } from "../productLists";
import { ThemeSwitcher } from "../theme/ThemeSwitcher";
import { useVocativeName } from "../vocative";
import styles from "./SideMenu.module.css";

/** Where «Мої замовлення» leads: the buyer's orders, a guest to /login first. */
export const ORDERS_PATH = "/account/orders";
/** «Повернення і обмін» (ADR-0034): open to guests too (the rules and «Увійти, щоб оформити»). */
export const RETURNS_PATH = "/returns";
/** «Мої питання» (ADR-0035): a logged-in buyer only. */
export const QUESTIONS_PATH = "/questions";
export const FOR_YOU_PATH = "/for-you";

/**
 * ☰ left of the FULLA logo and the side menu it opens (a native modal <dialog> sliding in from
 * the left): «Каталог», FULLA+, the buyer (or «Увійти»), «Вподобане», «Кошик», orders,
 * tracking, bonuses, «Для тебе», the city, «Продавати на FULLA», «Реклама на FULLA», «Інформація» and the apps.
 * Closed by ✕, Esc, a click on the dimmed page and any link; the focus goes back to ☰.
 */
export function SideMenu({ className }: { className?: string }) {
  const { pathname } = useLocation();
  // Open only on the page where it was opened: a link that navigates closes it.
  const [openPath, setOpenPath] = useState<string | null>(null);
  const open = openPath === pathname;
  const buttonRef = useRef<HTMLButtonElement>(null);
  const dialogId = useId();
  const hasQueries = useContext(QueryClientContext) !== undefined;
  return (
    <>
      <SideMenuButton
        buttonRef={buttonRef}
        className={className}
        open={open}
        controls={dialogId}
        onOpen={() => setOpenPath(pathname)}
      />
      {open && hasQueries && (
        <SideMenuDialog
          id={dialogId}
          opener={buttonRef}
          onClose={() => setOpenPath(null)}
        />
      )}
    </>
  );
}

/** ☰ «Меню» (hook-free; the tests render it in node). */
export function SideMenuButton({
  open,
  controls,
  onOpen,
  buttonRef,
  className,
}: {
  open: boolean;
  controls: string;
  onOpen: () => void;
  buttonRef?: Ref<HTMLButtonElement>;
  className?: string;
}) {
  return (
    <button
      ref={buttonRef}
      type="button"
      className={`${styles.menuButton} ${className ?? ""}`}
      aria-label={t.open}
      title={t.open}
      aria-expanded={open}
      aria-controls={controls}
      data-side-menu-button=""
      onClick={onOpen}
    >
      <BurgerIcon className={styles.menuIcon} />
    </button>
  );
}

function SideMenuDialog({
  id,
  opener,
  onClose,
}: {
  id: string;
  opener: { current: HTMLElement | null };
  onClose: () => void;
}) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const closeRef = useRef<HTMLButtonElement>(null);
  const navigate = useNavigate();
  const { buyer } = useBuyerSession();
  const avatar = useAvatarItems();
  const plus = usePlus();
  const favorites = useProductList(favoriteList);
  const cartCount = useCartCount();
  const cartEnabled = useCheckoutEnabled();
  const city = useCitySelection();
  const salesCount = useSalesCount();
  const bonuses = useBonuses();
  const platformDiscounts = usePlatformDiscounts();
  const questionsUnread = useMyQuestionsUnread();
  // «Привіт, Анастасіє!», as on /account; the name as it is while the vocative loads.
  const greetingName = useVocativeName(buyer?.name ?? "");
  const filters = useHeaderFiltersState();

  useEffect(() => {
    const dialog = dialogRef.current;
    if (dialog === null) return;
    // The focus goes back to ☰ when it closes, whatever closed it.
    const close = openModal(dialog, opener.current, closeRef.current);
    const unlock = lockPageScroll(document.body);
    return () => {
      unlock();
      close();
    };
  }, [opener]);

  const openCatalog = () => {
    onClose();
    // After the dialog is gone (its focus returned to ☰): the header's «Каталог», or the page
    // of the categories when the header has none on screen.
    window.setTimeout(() => {
      if (!requestCatalogMenu()) void navigate("/categories");
    }, 0);
  };

  const openFilters = () => {
    onClose();
    // After the dialog is gone (its focus returned to ☰): this page's filter panel, as
    // «Фільтри · N» over its content opens it; a page without filters (the cart, the checkout …)
    // goes to the catalogue's «Усі товари» and opens it there.
    window.setTimeout(() => {
      if (!openPageFilters()) void navigate("/", { state: OPEN_FILTERS_STATE });
    }, 0);
  };

  return createPortal(
    <SideMenuView
      id={id}
      dialogRef={dialogRef}
      closeRef={closeRef}
      onClose={onClose}
      onCatalog={openCatalog}
      onFilters={openFilters}
      filtersCount={filters.panelId === null ? 0 : filters.count}
      buyerName={buyer?.name ?? null}
      greetingName={greetingName}
      avatar={
        <BuyerAvatar
          size="var(--side-menu-hello-avatar-size)"
          decorative
          items={avatar.items}
        />
      }
      plusActive={plus.status?.active === true}
      favoritesCount={favorites.length}
      cartCount={cartEnabled ? cartCount : null}
      salesCount={salesCount}
      bonusBalance={bonuses.query.data?.balanceUah ?? null}
      platformDiscounts={platformDiscounts}
      questionsUnread={questionsUnread}
      city={
        <CityPicker
          value={city}
          onChange={saveCitySelection}
          icon={<PinIcon className={styles.rowIcon} />}
          className={styles.cityPicker}
          buttonClassName={styles.cityButton}
          popupClassName={styles.cityPopup}
        />
      }
      theme={<ThemeSwitcher />}
    />,
    document.body,
  );
}

type Stoppable = Pick<SyntheticEvent, "stopPropagation">;
const stop = (event: Stoppable) => event.stopPropagation();

/** A click on a link inside the menu: it navigates, so the menu closes. */
export function isLinkClick(target: unknown): boolean {
  return (
    typeof target === "object" &&
    target !== null &&
    "closest" in target &&
    typeof (target as Element).closest === "function" &&
    (target as Element).closest("a[href]") !== null
  );
}

export interface SideMenuViewProps {
  id: string;
  onClose: () => void;
  onCatalog: () => void;
  /** «Фільтри»: the page's filter panel (or the catalogue's, from a page without filters). */
  onFilters?: () => void;
  /** Active filters of this page: «Фільтри · N» (no N at 0), as over the page's content. */
  filtersCount?: number;
  /** The logged-in buyer's name; null = a guest («Увійти»). */
  buyerName: string | null;
  /** The name in the vocative for «Привіт, …!» (useVocativeName); the name itself without it. */
  greetingName?: string;
  /** The buyer's hedgehog (BuyerAvatar). */
  avatar?: ReactNode;
  plusActive: boolean;
  favoritesCount: number;
  /** null = checkout off: no «Кошик» (like the header). */
  cartCount: number | null;
  /** The city picker of the header (CityPicker). */
  city?: ReactNode;
  /** «Тема сайту» (ThemeSwitcher), a block above «Інформація». */
  theme?: ReactNode;
  /** Cards on a brand's sale now: «Акції» is shown only when > 0. */
  salesCount?: number;
  /** The buyer's bonus balance, UAH; null = a guest (or not loaded yet): «0 ₴». */
  bonusBalance?: number | null;
  /**
   * ADR-0033: FULLA's own discounts are on (`fulla.platform-funded-discounts`). Off (the
   * default): no «Бонусний рахунок», no «Бонуси» in «Інформація», no «−5%» of FULLA+.
   */
  platformDiscounts?: boolean;
  /** «Мої питання» (ADR-0035): brand answers not opened yet (a buyer only). */
  questionsUnread?: number;
  dialogRef?: Ref<HTMLDialogElement>;
  closeRef?: Ref<HTMLButtonElement>;
}

/** «Інформація»: «Бонуси» only while FULLA's own discounts are on (ADR-0033). */
export function visibleInfoSlugs(
  platformDiscounts: boolean,
): readonly InfoSlug[] {
  return platformDiscounts
    ? INFO_MENU_SLUGS
    : INFO_MENU_SLUGS.filter((slug) => slug !== "bonuses");
}

/** The side menu's markup without hooks (the tests read it in node). */
export function SideMenuView({
  id,
  onClose,
  onCatalog,
  onFilters,
  filtersCount = 0,
  buyerName,
  greetingName,
  avatar = null,
  plusActive,
  favoritesCount,
  cartCount,
  city = null,
  theme = null,
  salesCount = 0,
  bonusBalance = null,
  platformDiscounts = false,
  questionsUnread = 0,
  dialogRef,
  closeRef,
}: SideMenuViewProps) {
  const titleId = `${id}-title`;
  const loggedIn = buyerName !== null;
  return (
    <dialog
      ref={dialogRef}
      id={id}
      className={styles.dialog}
      aria-labelledby={titleId}
      onCancel={(event) => {
        // Esc: React state closes it (the browser would on its own).
        event.preventDefault();
        event.stopPropagation();
        onClose();
      }}
      onClick={(event) => {
        event.stopPropagation();
        if (isBackdropClick(event) || isLinkClick(event.target)) onClose();
      }}
      onPointerDown={stop}
      onKeyDown={stop}
    >
      <div className={styles.panel}>
        <div className={styles.top}>
          <h2 id={titleId} className={styles.visuallyHidden}>
            {t.label}
          </h2>
          <Link to="/" className={styles.logo} aria-label={t.logo}>
            <img src={logoPng} alt="" className={styles.logoImage} />
          </Link>
          <button
            ref={closeRef}
            type="button"
            className={styles.close}
            aria-label={t.close}
            title={t.close}
            data-side-menu-close=""
            onClick={onClose}
          >
            <CloseIcon />
          </button>
        </div>

        <nav className={styles.body} aria-label={t.navLabel}>
          {/* The buyer first (or «Увійти» for a guest), above «Каталог» | «Фільтри». */}
          <div
            className={
              loggedIn ? `${styles.block} ${styles.helloBlock}` : styles.block
            }
          >
            {loggedIn ? (
              <Link to="/account" className={styles.hello}>
                {avatar}
                <span>
                  {buyerProfileTexts.hello(greetingName ?? buyerName)}
                </span>
              </Link>
            ) : (
              <div className={styles.guest}>
                <p className={styles.guestText}>{t.guestText}</p>
                <Link to="/login" className={styles.signIn}>
                  {t.signIn}
                </Link>
              </div>
            )}
          </div>

          {/* «Каталог» and «Фільтри» side by side (one under the other in a very narrow menu). */}
          <div className={styles.menuButtons}>
            <button
              type="button"
              className={styles.catalog}
              data-side-menu-catalog=""
              onClick={onCatalog}
            >
              <CatalogHangerIcon className={styles.catalogIcon} />
              {t.catalog}
            </button>

            <button
              type="button"
              className={styles.catalog}
              data-side-menu-filters=""
              aria-label={
                filtersCount > 0
                  ? `${filtersBarTexts.filters}, ${filtersBarTexts.activeFilters(filtersCount)}`
                  : undefined
              }
              onClick={onFilters}
            >
              <FiltersIcon className={styles.catalogIcon} strokeWidth={2} />
              {filtersCount > 0
                ? filtersBarTexts.filtersCount(filtersCount)
                : filtersBarTexts.filters}
            </button>
          </div>

          <Link to="/plus" className={`${styles.block} ${styles.plus}`}>
            {plusActive ? (
              <>
                <span className={styles.plusTitle}>{t.plusActive}</span>
                {platformDiscounts && (
                  <span className={styles.plusText}>
                    {discountTexts.plusDiscount}
                  </span>
                )}
                <span className={styles.plusManage}>{t.plusManage}</span>
              </>
            ) : (
              <>
                <span className={styles.plusTitle}>
                  {t.plusTitle}
                  <span className={styles.plusBadge}>{t.plusBadge}</span>
                </span>
                <span className={styles.plusText}>{t.plusText}</span>
                {platformDiscounts && (
                  <span className={styles.plusText}>
                    {discountTexts.plusDiscount}
                  </span>
                )}
              </>
            )}
          </Link>

          <ul className={`${styles.block} ${styles.rows}`}>
            {/* «Знижки й акції»: only while some card is on a brand's sale. */}
            {salesCount > 0 && (
              <MenuRow
                to={SALES_PATH}
                icon={<PercentIcon />}
                label={discountTexts.menuSales}
              />
            )}
            <MenuRow
              to="/favorites"
              icon={<HeartIcon />}
              label={t.favorites}
              count={favoritesCount}
            />
            {cartCount !== null && (
              <MenuRow
                to="/cart"
                icon={<CartIcon />}
                label={t.cart}
                count={cartCount}
              />
            )}
            <MenuRow
              to={loggedIn ? ORDERS_PATH : "/login"}
              icon={<OrdersIcon />}
              label={t.orders}
            />
            <MenuRow
              to={RETURNS_PATH}
              icon={<ReturnIcon />}
              label={returnsTexts.menu}
            />
            {/* «Мої питання» (ADR-0035): a buyer's questions to brands, with new answers. */}
            {loggedIn && (
              <MenuRow
                to={QUESTIONS_PATH}
                icon={<MessageIcon />}
                label={questionTexts.menu}
                count={questionsUnread}
              />
            )}
            <MenuRow
              to={infoPath("tracking")}
              icon={<ParcelIcon />}
              label={t.tracking}
            />
            {platformDiscounts && (
              <MenuRow
                to={infoPath("bonuses")}
                icon={<CoinIcon />}
                label={t.bonuses}
                badge={
                  bonusBalance === null
                    ? t.bonusAmount
                    : discountTexts.bonusBalance(bonusBalance)
                }
              />
            )}
            <MenuRow
              to={FOR_YOU_PATH}
              icon={<SparkleIcon />}
              label={t.forYou}
            />
            <MenuRow
              to={EVENTS_PATH}
              icon={<DressIcon />}
              label={eventsTexts.menu}
            />
            <MenuRow
              to={CERTIFICATE_PATH}
              icon={<GiftIcon />}
              label={certificateTexts.menu}
            />
          </ul>

          <ul className={`${styles.block} ${styles.rows}`}>
            <li className={styles.cityRow}>
              <span className={styles.cityLabel}>{t.changeCity}</span>
              {city}
            </li>
            <MenuRow to={SELL_PATH} icon={<StoreIcon />} label={t.sell} />
            <MenuRow
              to={ADVERTISE_PATH}
              icon={<MegaphoneIcon />}
              label={t.advertise}
            />
          </ul>

          {theme !== null && (
            <section className={styles.block} data-side-menu-theme="">
              {theme}
            </section>
          )}

          <section className={styles.block} aria-labelledby={`${id}-info`}>
            <h3 id={`${id}-info`} className={styles.blockTitle}>
              {t.infoTitle}
            </h3>
            <ul className={styles.infoGrid}>
              {visibleInfoSlugs(platformDiscounts).map((slug) => (
                <li key={slug}>
                  <Link to={infoPath(slug)} className={styles.infoLink}>
                    {infoTexts.pages[slug].title}
                  </Link>
                </li>
              ))}
            </ul>
          </section>

          <section className={styles.block} aria-labelledby={`${id}-apps`}>
            <h3 id={`${id}-apps`} className={styles.blockTitle}>
              {t.appTitle}
            </h3>
            <ul className={styles.apps}>
              <AppBadge icon={<AppleIcon />} store={t.appStore} />
              <AppBadge icon={<PlayStoreIcon />} store={t.googlePlay} />
            </ul>
          </section>
        </nav>
      </div>
    </dialog>
  );
}

function MenuRow({
  to,
  icon,
  label,
  count,
  badge,
}: {
  to: string;
  icon: ReactNode;
  label: string;
  count?: number;
  badge?: string;
}) {
  const shown = count !== undefined && count > 0;
  return (
    <li>
      <Link
        to={to}
        className={styles.row}
        aria-label={shown ? t.withCount(label, count) : undefined}
      >
        <span className={styles.rowIcon} aria-hidden="true">
          {icon}
        </span>
        <span className={styles.rowLabel}>{label}</span>
        {shown && (
          <span className={styles.count} aria-hidden="true" data-count="">
            {count > 99 ? "99+" : count}
          </span>
        )}
        {badge !== undefined && <span className={styles.amount}>{badge}</span>}
      </Link>
    </li>
  );
}

/** «App Store» / «Google Play»: black, «Скоро», not a link yet. */
function AppBadge({ icon, store }: { icon: ReactNode; store: string }) {
  return (
    <li>
      <span
        className={styles.app}
        role="link"
        aria-disabled="true"
        aria-label={t.appSoonLabel(store)}
      >
        <span className={styles.appIcon} aria-hidden="true">
          {icon}
        </span>
        <span className={styles.appText} aria-hidden="true">
          <span className={styles.appSoon}>{t.appSoon}</span>
          <span className={styles.appStore}>{store}</span>
        </span>
      </span>
    </li>
  );
}
