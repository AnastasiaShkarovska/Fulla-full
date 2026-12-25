import { redirect, type RouteObject } from "react-router";
import { loginPath } from "./features/buyer-auth/loginTabs";
import { accountPath } from "./shared/accountTabs";

/**
 * Addresses that no longer have a page of their own. «Вподобане зі свайпів» was merged into
 * «Вподобане», so an old link or bookmark lands there.
 */
export const legacyRoutes: RouteObject[] = [
  { path: "/swipe-favorites", loader: () => redirect("/favorites") },
  // Brand login became the «Вхід для бренду» tab of the single /login page.
  { path: "/brand/login", loader: () => redirect(loginPath("brand")) },
  // The buyer's cabinet became tabs of /account (a guest goes on to /login from there).
  { path: "/account/orders", loader: () => redirect(accountPath("orders")) },
  { path: "/account/profile", loader: () => redirect(accountPath("details")) },
  { path: "/questions", loader: () => redirect(accountPath("questions")) },
];
