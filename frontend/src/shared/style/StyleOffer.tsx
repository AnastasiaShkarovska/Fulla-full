import { Link, useLocation } from "react-router";
import { styleTexts as t } from "../messages.uk";
import { useSession } from "../session";
import { isEmptyStyle, useStylePreferences } from "./stylePreferences";
import { dismissStyleOffer, useStyleOfferDismissed } from "./offerDismissal";
import styles from "./StyleOffer.module.css";

/** Where the offer may appear: the buyer's own pages, never over the feed (BR-03). */
const OFFER_PATHS = new Set(["/account", "/favorites"]);

/**
 * «Налаштуй стрічку під себе за 30 секунд»: a small, closable note for a logged-in buyer who
 * has chosen nothing yet — after registration, and once to the buyers from before. Never a
 * dialog and never in front of the feed; «Пропустити» hides it for good.
 */
export function StyleOffer() {
  const isBuyer = useSession().data?.accountType === "BUYER";
  const prefs = useStylePreferences();
  const dismissed = useStyleOfferDismissed();
  const { pathname } = useLocation();
  if (!isBuyer || dismissed || !isEmptyStyle(prefs)) return null;
  if (!OFFER_PATHS.has(pathname)) return null;
  return (
    <aside className={styles.offer} aria-labelledby="style-offer-title">
      <div className={styles.text}>
        <p id="style-offer-title" className={styles.title}>
          {t.offerTitle}
        </p>
        <p className={styles.hint}>{t.offerText}</p>
      </div>
      <div className={styles.actions}>
        <Link
          to="/account/style"
          className={styles.go}
          onClick={dismissStyleOffer}
        >
          {t.configure}
        </Link>
        <button
          type="button"
          className={styles.skip}
          onClick={dismissStyleOffer}
        >
          {t.offerSkip}
        </button>
      </div>
    </aside>
  );
}
