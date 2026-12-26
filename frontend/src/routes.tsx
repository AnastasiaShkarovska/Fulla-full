import { BrandReviewsPage } from "./features/cabinet-reviews/BrandReviewsPage";
import { AccountPage } from "./features/account/AccountPage";
import { HedgehogWardrobePage } from "./features/account/HedgehogWardrobePage";
import { RequireBuyer } from "./shared/RequireBuyer";
import type { RouteObject } from "react-router";
import { legacyRoutes } from "./legacyRoutes";
import { Layout } from "./shared/Layout";
import { NotFoundPage } from "./shared/NotFoundPage";
import { RequireBrand } from "./shared/RequireBrand";
import { RouteError } from "./shared/RouteError";
import { CatalogPage } from "./features/catalog/CatalogPage";
import { CategoriesRoute } from "./features/new-arrivals/NewArrivalsPage";
import { FeedPage } from "./features/feed/FeedPage";
import { LooksPage } from "./features/looks/LooksPage";
import { FavoritesPage } from "./features/favorites/FavoritesPage";
import { ForYouPage } from "./features/favorites/ForYouPage";
import { SearchPage } from "./features/search/SearchPage";
import { BuyerRegisterPage } from "./features/buyer-auth/BuyerRegisterPage";
import { LoginPage } from "./features/buyer-auth/LoginPage";
import { ForgotPasswordPage } from "./features/buyer-auth/ForgotPasswordPage";
import { BrandRegisterPage } from "./features/cabinet-auth/BrandRegisterPage";
import { BrandHomePage } from "./features/cabinet-home/BrandHomePage";
import { BrandProfilePage } from "./features/cabinet-profile/BrandProfilePage";
import { BrandProductsPage } from "./features/cabinet-products/BrandProductsPage";
import { BrandProductPage } from "./features/cabinet-products/BrandProductPage";
import { CartPage } from "./features/cart/CartPage";
import { CheckoutPage } from "./features/checkout/CheckoutPage";
import {
  PaymentHandoffPage,
  FakePayPage,
  OrderFailedPage,
  OrderSuccessPage,
  PaymentReturnPage,
  PayStepsPage,
} from "./features/checkout/ResultPages";
import { TermsPage } from "./features/checkout/TermsPage";
import { BrandOrdersPage } from "./features/orders/BrandOrdersPage";
import { BrandPaymentsPage } from "./features/cabinet-payments/BrandPaymentsPage";
import { BrandStatsPage } from "./features/cabinet-payments/BrandStatsPage";
import { MyOrderPage } from "./features/orders/MyOrdersPage";
import { PlusPage } from "./features/plus/PlusPage";
import { CERTIFICATE_PATH } from "./features/certificate/certificatePath";
import { ADVERTISE_PATH } from "./features/advertise/advertisePath";
import { EventPage } from "./features/events/EventPage";
import { EventsPage } from "./features/events/EventsPage";
import { EVENTS_PATH } from "./features/events/eventsPath";
import { SELL_PATH } from "./features/sell/sellPath";
import { StylePage } from "./features/account/StylePage";
import { InfoPage } from "./features/info/InfoPage";
import { ReturnsPage } from "./features/returns/ReturnsPage";
import { BrandReturnsPage } from "./features/cabinet-returns/BrandReturnsPage";
import {
  AdminLoginPage,
  AdminReturnPage,
  AdminReturnsPage,
  RequireAdmin,
} from "./features/admin/AdminPages";
import { ReturnDetailsPage } from "./features/returns/ReturnDetailsPage";
import { MyQuestionPage } from "./features/questions/MyQuestionsPage";
import { BrandQuestionsPage } from "./features/cabinet-questions/BrandQuestionsPage";
import { AdminQuestionReportsPage } from "./features/admin/QuestionReportsPage";
import {
  BrandRewardsHowPage,
  BrandRewardsPage,
} from "./features/cabinet-rewards/BrandRewardsPage";
import { AdminAdvertisePage } from "./features/admin/AdvertiseRequestsPage";
import { AdminRewardsPage } from "./features/admin/RewardsAdminPage";

/**
 * Routes from ADR-0008 and overview.md §5. A page that throws shows the hedgehog's full-screen
 * error (RouteError → shared/HedgehogScreen); «Спробувати ще» reloads the page.
 */
export const routes: RouteObject[] = [
  {
    element: <Layout />,
    // Only when the header itself fails: the page without it.
    errorElement: <RouteError />,
    children: [
      {
        errorElement: <RouteError />,
        children: [
          { path: "/", element: <CatalogPage /> },
          // «Категорії»: the only place to choose «Жіноче» / «Чоловіче» and categories.
          // ?new=true: «Новинки» (ADR-0036), the cards first published in the last 14 days.
          { path: "/categories", element: <CategoriesRoute /> },
          { path: "/feed", element: <FeedPage /> },
          // «Образи»: every look of these 3 days (ADR-0031 п. 8, features/looks).
          { path: "/looks", element: <LooksPage /> },
          // «Одяг на подію»: every event, and one of them (features/events).
          { path: EVENTS_PATH, element: <EventsPage /> },
          { path: `${EVENTS_PATH}/:event`, element: <EventPage /> },
          // Old addresses that moved (legacyRoutes.ts).
          ...legacyRoutes,
          { path: "/favorites", element: <FavoritesPage /> },
          // «Для тебе» on its own page (also a tab of /favorites).
          { path: "/for-you", element: <ForYouPage /> },
          { path: "/search", element: <SearchPage /> },
          // «Акції»: the results of /search?sale=1&sort=discount under their own heading.
          { path: "/sales", element: <SearchPage sales /> },
          // Checkout on the platform (ADR-0029): each page is a 404 while the flag is off.
          { path: "/cart", element: <CartPage /> },
          { path: "/checkout", element: <CheckoutPage /> },
          { path: "/checkout/pay/fake", element: <FakePayPage /> },
          { path: "/checkout/pay/go", element: <PaymentHandoffPage /> },
          { path: "/checkout/pay", element: <PayStepsPage /> },
          { path: "/checkout/return", element: <PaymentReturnPage /> },
          { path: "/checkout/success", element: <OrderSuccessPage /> },
          { path: "/checkout/failed", element: <OrderFailedPage /> },
          { path: "/terms", element: <TermsPage /> },
          // Placeholders of the side menu («Інформація», «Відстежити посилку», «Бонуси»).
          { path: "/info/:slug", element: <InfoPage /> },
          // FULLA+ (ADR-0030): open to everyone; «Підписатись» sends a guest to /login.
          { path: "/plus", element: <PlusPage /> },
          // «Сертифікат FULLA»: a demo showcase, loaded only when opened.
          {
            path: CERTIFICATE_PATH,
            lazy: async () => ({
              Component: (
                await import("./features/certificate/CertificatePage")
              ).CertificatePage,
            }),
          },
          // «Продавати на FULLA»: the page for brands, loaded only when opened.
          {
            path: SELL_PATH,
            lazy: async () => ({
              Component: (await import("./features/sell/SellPage")).SellPage,
            }),
          },
          // «Реклама на FULLA»: the formats and the request form.
          {
            path: ADVERTISE_PATH,
            lazy: async () => ({
              Component: (await import("./features/advertise/AdvertisePage"))
                .AdvertisePage,
            }),
          },
          // «Твій стиль»: open to guests too (kept in this browser, moved to the account at login).
          { path: "/account/style", element: <StylePage /> },
          // «Повернення і обмін» (ADR-0034): the rules for everyone, the request for a buyer.
          { path: "/returns", element: <ReturnsPage /> },
          { path: "/register", element: <BuyerRegisterPage /> },
          { path: "/login", element: <LoginPage /> },
          {
            element: <RequireBuyer />,
            children: [
              { path: "/account", element: <AccountPage /> },
              { path: "/account/hedgehog", element: <HedgehogWardrobePage /> },
              { path: "/account/orders/:number", element: <MyOrderPage /> },
              { path: "/returns/:id", element: <ReturnDetailsPage /> },
              // One question of «Питання» (ADR-0035); the list is a tab of /account.
              { path: "/questions/:id", element: <MyQuestionPage /> },
            ],
          },
          { path: "/forgot-password", element: <ForgotPasswordPage /> },
          { path: "/brand/register", element: <BrandRegisterPage /> },
          {
            // Cabinet pages need a brand session (US-21.1 CL).
            element: <RequireBrand />,
            errorElement: <RouteError />,
            children: [
              { path: "/brand", element: <BrandHomePage /> },
              { path: "/brand/profile", element: <BrandProfilePage /> },
              { path: "/brand/products", element: <BrandProductsPage /> },
              { path: "/brand/products/:id", element: <BrandProductPage /> },
              { path: "/brand/orders", element: <BrandOrdersPage /> },
              { path: "/brand/returns", element: <BrandReturnsPage /> },
              { path: "/brand/payments", element: <BrandPaymentsPage /> },
              { path: "/brand/stats", element: <BrandStatsPage /> },
              { path: "/brand/reviews", element: <BrandReviewsPage /> },
              { path: "/brand/questions", element: <BrandQuestionsPage /> },
              // ADR-0037: «Нагороди» and its open rules.
              { path: "/brand/rewards", element: <BrandRewardsPage /> },
              { path: "/brand/rewards/how", element: <BrandRewardsHowPage /> },
            ],
          },
          // The administrator (ADR-0034): no registration, accounts from `npm run admin:create`.
          { path: "/admin/login", element: <AdminLoginPage /> },
          {
            element: <RequireAdmin />,
            children: [
              { path: "/admin", element: <AdminReturnsPage /> },
              { path: "/admin/returns", element: <AdminReturnsPage /> },
              { path: "/admin/returns/:id", element: <AdminReturnPage /> },
              {
                path: "/admin/questions",
                element: <AdminQuestionReportsPage />,
              },
              { path: "/admin/rewards", element: <AdminRewardsPage /> },
              { path: "/admin/advertise", element: <AdminAdvertisePage /> },
            ],
          },
          { path: "*", element: <NotFoundPage /> },
        ],
      },
    ],
  },
];
