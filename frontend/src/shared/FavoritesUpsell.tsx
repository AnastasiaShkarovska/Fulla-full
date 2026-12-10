import { Link } from "react-router";
import {
  FAVORITES_LIMIT_ACCOUNT,
  FAVORITES_LIMIT_PLUS,
  type FavoritesTier,
} from "./favoritesLimit";
import { favoritesLimitTexts as t } from "./messages.uk";
import styles from "./FavoritesUpsell.module.css";

/**
 * How to keep more in «Вподобане» (ADR-0012): a guest logs in (120), a buyer gets FULLA+ (220);
 * null for FULLA+, the top.
 */
export function favoritesUpsell(
  tier: FavoritesTier,
): { text: string; to: string } | null {
  if (tier === "guest") {
    return { text: t.guestUpsell(FAVORITES_LIMIT_ACCOUNT), to: "/login" };
  }
  if (tier === "account") {
    return { text: t.plusUpsell(FAVORITES_LIMIT_PLUS), to: "/plus" };
  }
  return null;
}

/** The hint by the counter of /favorites: a link to /login or /plus; nothing with FULLA+. */
export function FavoritesUpsell({ tier }: { tier: FavoritesTier }) {
  const upsell = favoritesUpsell(tier);
  if (upsell === null) return null;
  return (
    <Link to={upsell.to} className={styles.upsell} data-upsell={tier}>
      {upsell.text}
    </Link>
  );
}
