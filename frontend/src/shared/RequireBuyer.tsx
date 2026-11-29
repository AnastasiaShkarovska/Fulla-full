import { Navigate, Outlet } from "react-router";
import { useBuyerSession, type BuyerSession } from "./buyerSession";
import { buyerProfileTexts as t } from "./messages.uk";

/** What /account does for this session: wait, send to /login, or show the page. */
export function buyerRouteDecision(
  session: Pick<BuyerSession, "isPending" | "isLoggedIn">,
): "loading" | "login" | "show" {
  if (session.isPending) return "loading";
  return session.isLoggedIn ? "show" : "login";
}

/**
 * Route wrapper for /account: without a buyer session the user goes to /login. Convenience
 * only — GET /api/buyer/me stays the authority (401 / 403).
 */
export function RequireBuyer() {
  switch (buyerRouteDecision(useBuyerSession())) {
    case "loading":
      return <p role="status">{t.loading}</p>;
    case "login":
      return <Navigate to="/login" replace />;
    case "show":
      return <Outlet />;
  }
}
