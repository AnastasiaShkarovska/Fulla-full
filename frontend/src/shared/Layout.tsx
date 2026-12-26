import { Link, NavLink, Outlet, useLocation, useNavigate } from "react-router";
import { CERTIFICATE_PATH } from "../features/certificate/certificatePath";
import { ADVERTISE_PATH } from "../features/advertise/advertisePath";
import { EVENTS_PATH } from "../features/events/eventsPath";
import { SELL_PATH } from "../features/sell/sellPath";
import { useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useLogoutBrand } from "../features/cabinet-auth/api";
import { BrandOrdersNavLink } from "../features/orders/BrandOrdersPage";
import { BrandReturnsNavLink } from "../features/cabinet-returns/BrandReturnsPage";
import { BrandReviewsNavLink } from "../features/cabinet-reviews/BrandReviewsPage";
import { BrandQuestionsNavLink } from "../features/cabinet-questions/BrandQuestionsPage";
import { BrandPaymentsNavLink } from "../features/cabinet-payments/BrandPaymentsPage";
import { BrandStatsNavLink } from "../features/cabinet-payments/BrandStatsPage";
import { ConfirmDialog } from "./ConfirmDialog";
import { BuyerHeader } from "./BuyerHeader";
import { FavoritesLimitDialog } from "./FavoritesLimitDialog";
import { errorMessage } from "./errors";
import { HedgehogIcon } from "./HedgehogIcon";
import { ScrollTopButton } from "./ScrollTopButton";
import {
  adminQuestionTexts,
  advertiseTexts,
  rewardsTexts,
  adminTexts,
  cabinetHeaderTexts as h,
  confirmTexts,
} from "./messages";
import { adminLogout } from "../features/admin/api";
import { useFavoritesSync } from "./favoritesSync";
import { useStyleSync } from "./style/styleSync";
import { StyleOffer } from "./style/StyleOffer";
import { sessionQueryKey, useSession } from "./session";
import { useThemeSync } from "./theme/theme";
import { AwardsProvider } from "./RewardBadge/AwardChip";
import styles from "./Layout.module.css";

export function Layout() {
  // Loaded on every page: the first POST of a form needs the CSRF cookie it sets.
  const session = useSession();
  // A logged-in buyer's «Вподобане» comes from the server and every change goes there.
  useFavoritesSync();
  // «Твій стиль»: a guest's choices move to the account after login; the account's come back.
  useStyleSync();
  // «Тема сайту»: the stored choice («Світла» by default); a logged-in buyer's from the account.
  useThemeSync();
  const logout = useLogoutBrand();
  // «Вийти» only asks; the logout runs after the confirmation in the dialog.
  const [confirmLogout, setConfirmLogout] = useState(false);
  const navigate = useNavigate();
  // ADR-0002: the cabinet (/brand/...) is desktop-first and gets the wide container,
  // buyer pages stay in the narrow one. Widths are tokens in tokens.css.
  const { pathname } = useLocation();
  // The administrator's pages (ADR-0034) look like the brand cabinet: its cream and its bar.
  const isCabinet = isBrandCabinetPath(pathname) || isAdminPath(pathname);
  // The catalogue home page, the feed (buttons beside the card) and the «Вподобане» grid need the room on a laptop;
  // the pages themselves keep their content narrow where needed.
  const isWide =
    isCabinet ||
    pathname === "/" ||
    pathname === "/categories" ||
    pathname === "/feed" ||
    pathname === "/favorites" ||
    // «Для тебе» on its own page: the same rows as the tab of «Вподобане».
    pathname === "/for-you" ||
    // «Одяг на подію» and its events: the catalogue's grid.
    pathname === EVENTS_PATH ||
    pathname.startsWith(`${EVENTS_PATH}/`) ||
    // Search results: the catalogue's grid, so the catalogue's width.
    pathname === "/search" ||
    // The cart: the list and the «Разом» column side by side, in the catalogue's width.
    pathname === "/cart" ||
    // Checkout: the steps and «Ваше замовлення» side by side, like the cart.
    pathname === "/checkout" ||
    // «Дякуємо! Замовлення прийнято»: its own 760px column (OrderSuccess.module.css), so the
    // title keeps to two lines on a laptop; FULLA+: its card grows to --container-form there.
    pathname === "/checkout/success" ||
    pathname === "/plus" ||
    // «Сертифікат FULLA»: two columns over the content width.
    pathname === CERTIFICATE_PATH ||
    // «Продавати на FULLA»: the text beside the picture, the cards in rows.
    pathname === SELL_PATH ||
    pathname === ADVERTISE_PATH ||
    // «Повернення і обмін»: the order and «Мої заявки» beside «Правила», over the content
    // width (/returns/:id keeps its own narrow column, Returns.module.css .page).
    pathname === "/returns" ||
    // The auth card is up to 880px wide (--auth-card-width): more than the narrow column.
    pathname === "/login" ||
    pathname === "/register" ||
    // /account and /account/hedgehog: the card (--account-card-width, up to 672px) is wider
    // than the narrow column.
    pathname === "/account" ||
    pathname.startsWith("/account/");

  return (
    <div className={layoutClassName(pathname, isWide)}>
      {/* Buyer pages get the buyer header; the brand cabinet its own black bar (logo + menu only). */}
      {!isCabinet && <BuyerHeader />}
      {/* «Вподобане заповнене»: one dialog for the feed, the catalogue hearts and the rest. */}
      {!isCabinet && <FavoritesLimitDialog />}
      {isCabinet && (
        <header className="layout-header">
          <div className="layout-header-inner">
            {/* The buyer's thin-bar hedgehog (the same component and image) on the same black. */}
            <Link
              className="layout-logo"
              to="/brand"
              aria-label={h.logoLabel}
              title={h.logoLabel}
            >
              <HedgehogIcon className="layout-logo-image" />
            </Link>
            {session.data?.accountType === "BRAND" && (
              <nav className={`layout-nav ${styles.nav}`} aria-label={h.nav}>
                {/* end: «Головна» is not highlighted on /brand/profile and /brand/products. */}
                <NavLink to="/brand" end>
                  {h.home}
                </NavLink>
                <NavLink to="/brand/profile">{h.profile}</NavLink>
                <NavLink to="/brand/products">{h.products}</NavLink>
                <BrandOrdersNavLink />
                <BrandReturnsNavLink />
                <BrandPaymentsNavLink />
                <BrandStatsNavLink />
                <BrandReviewsNavLink />
                <BrandQuestionsNavLink />
                <NavLink to="/brand/rewards">{rewardsTexts.nav}</NavLink>
                <button
                  type="button"
                  className={`layout-logout ${styles.logout}`}
                  disabled={logout.isPending}
                  onClick={() => setConfirmLogout(true)}
                >
                  {h.logout}
                </button>
              </nav>
            )}
            {session.data?.accountType === "ADMIN" && <AdminNav />}
            {logout.isError && <p role="alert">{errorMessage(logout.error)}</p>}
          </div>
        </header>
      )}
      {/* Outside the header row: a closed <dialog> must not take a place (or a frame) in it. */}
      {isCabinet && (
        <ConfirmDialog
          open={confirmLogout}
          title={confirmTexts.logoutQuestion}
          confirmLabel={confirmTexts.logoutConfirm}
          onConfirm={() => {
            setConfirmLogout(false);
            logout.mutate(undefined, {
              onSuccess: () => navigate("/login?tab=brand"),
            });
          }}
          onCancel={() => setConfirmLogout(false)}
        />
      )}
      <main className="layout-main">
        <StyleOffer />
        {/* ADR-0037: every brand's awards for the chips of the cards, tiles and brand pages. */}
        <AwardsProvider>
          <Outlet />
        </AwardsProvider>
      </main>
      {/* «На початок сторінки»: the round arrow bottom right, after scrolling down. */}
      <ScrollTopButton />
    </div>
  );
}

/** /account and the pages inside it (/account/profile, /account/hedgehog …). */
export function isAccountPath(pathname: string): boolean {
  return pathname === "/account" || pathname.startsWith("/account/");
}

/** The brand cabinet: /brand and every page inside it (/brand/profile, /brand/products …). */
export function isBrandCabinetPath(pathname: string): boolean {
  return pathname === "/brand" || pathname.startsWith("/brand/");
}

/** The administrator (ADR-0034): /admin/login, /admin/returns … */
export function isAdminPath(pathname: string): boolean {
  return pathname === "/admin" || pathname.startsWith("/admin/");
}

/**
 * The layout's classes:
 * - `layout--account` gives the buyer's cabinet at least a screen of height (index.css), so
 *   they can always scroll past the full header and it folds into the bar and back like on the
 *   home page; their own content is often shorter than a laptop screen;
 * - `layout--cabinet` (the brand cabinet and the administrator): the warm milky background,
 *   on this element only — never on body or :root, so it can't stay behind on another page
 *   after a client-side navigation (the class goes with the route);
 * - `layout--brand` (the brand cabinet only): the gold accent on the cabinet's own bar, links
 *   and focus rings (index.css);
 * - `layout--buyer` (every page but the brand cabinet): the warm milky page background
 *   (index.css, --color-page-buyer; dark in the dark themes).
 */
export function layoutClassName(pathname: string, isWide: boolean): string {
  return [
    "layout",
    isWide && "layout--wide",
    isAccountPath(pathname) && "layout--account",
    (isBrandCabinetPath(pathname) || isAdminPath(pathname)) &&
      "layout--cabinet",
    (isBrandCabinetPath(pathname) || isAdminPath(pathname)) && "layout--brand",
    !isBrandCabinetPath(pathname) && !isAdminPath(pathname) && "layout--buyer",
  ]
    .filter(Boolean)
    .join(" ");
}

/** The administrator's bar: «Повернення» and «Вийти» (ADR-0034). */
function AdminNav() {
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const logout = useMutation({
    mutationFn: adminLogout,
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: sessionQueryKey });
      void navigate("/admin/login");
    },
  });
  return (
    <nav className={`layout-nav ${styles.nav}`} aria-label={adminTexts.nav}>
      <NavLink to="/admin/returns">{adminTexts.returnsTitle}</NavLink>
      <NavLink to="/admin/questions">{adminQuestionTexts.nav}</NavLink>
      <NavLink to="/admin/rewards">{rewardsTexts.adminNav}</NavLink>
      <NavLink to="/admin/advertise">{advertiseTexts.admin.nav}</NavLink>
      <button
        type="button"
        className={`layout-logout ${styles.logout}`}
        disabled={logout.isPending}
        onClick={() => logout.mutate()}
      >
        {adminTexts.logout}
      </button>
    </nav>
  );
}
