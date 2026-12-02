import { AccountPage } from "./features/account/AccountPage";
import { BuyerProfilePage } from "./features/account/BuyerProfilePage";
import { HedgehogWardrobePage } from "./features/account/HedgehogWardrobePage";
import { RequireBuyer } from "./shared/RequireBuyer";
import type { RouteObject } from "react-router";
import { legacyRoutes } from "./legacyRoutes";
import { Layout } from "./shared/Layout";
import { NotFoundPage } from "./shared/NotFoundPage";
import { RequireBrand } from "./shared/RequireBrand";
import { RouteError } from "./shared/RouteError";
import { CatalogPage } from "./features/catalog/CatalogPage";
import { FeedPage } from "./features/feed/FeedPage";
import { FavoritesPage } from "./features/favorites/FavoritesPage";
import { SearchPage } from "./features/search/SearchPage";
import { BuyerRegisterPage } from "./features/buyer-auth/BuyerRegisterPage";
import { LoginPage } from "./features/buyer-auth/LoginPage";
import { ForgotPasswordPage } from "./features/buyer-auth/ForgotPasswordPage";
import { ResetPasswordPage } from "./features/buyer-auth/ResetPasswordPage";
import { BrandRegisterPage } from "./features/cabinet-auth/BrandRegisterPage";
import { BrandHomePage } from "./features/cabinet-home/BrandHomePage";
import { BrandProfilePage } from "./features/cabinet-profile/BrandProfilePage";
import { BrandProductsPage } from "./features/cabinet-products/BrandProductsPage";
import { BrandProductPage } from "./features/cabinet-products/BrandProductPage";

/**
 * Routes from ADR-0008 and overview.md §5. A page that throws shows «Щось пішло не так»
 * (RouteError) in place of that page only: the header stays and the rest of the site works.
 * The cabinet has its own boundary, which leads back to the cabinet.
 */
export const routes: RouteObject[] = [
  {
    element: <Layout />,
    // Only when the header itself fails: the page without it.
    errorElement: <RouteError area="site" />,
    children: [
      {
        errorElement: <RouteError area="site" />,
        children: [
          { path: "/", element: <CatalogPage /> },
          { path: "/feed", element: <FeedPage /> },
          // Old addresses that moved (legacyRoutes.ts).
          ...legacyRoutes,
          { path: "/favorites", element: <FavoritesPage /> },
          { path: "/search", element: <SearchPage /> },
          { path: "/register", element: <BuyerRegisterPage /> },
          { path: "/login", element: <LoginPage /> },
          {
            element: <RequireBuyer />,
            children: [
              { path: "/account", element: <AccountPage /> },
              { path: "/account/hedgehog", element: <HedgehogWardrobePage /> },
              { path: "/account/profile", element: <BuyerProfilePage /> },
            ],
          },
          { path: "/forgot-password", element: <ForgotPasswordPage /> },
          // The link of the reset email (ADR-0026).
          { path: "/reset-password", element: <ResetPasswordPage /> },
          { path: "/brand/register", element: <BrandRegisterPage /> },
          {
            // Cabinet pages need a brand session (US-21.1 CL).
            element: <RequireBrand />,
            errorElement: <RouteError area="cabinet" />,
            children: [
              { path: "/brand", element: <BrandHomePage /> },
              { path: "/brand/profile", element: <BrandProfilePage /> },
              { path: "/brand/products", element: <BrandProductsPage /> },
              { path: "/brand/products/:id", element: <BrandProductPage /> },
            ],
          },
          { path: "*", element: <NotFoundPage /> },
        ],
      },
    ],
  },
];
