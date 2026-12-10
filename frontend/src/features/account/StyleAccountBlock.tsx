import { Link } from "react-router";
import { styleTexts as t } from "../../shared/messages.uk";
import {
  choiceCount,
  useStylePreferences,
} from "../../shared/style/stylePreferences";
import { dismissStyleOffer } from "../../shared/style/offerDismissal";
import styles from "./AccountPage.module.css";

/** «Твій стиль» on /account: a short hint (what is chosen) and «Налаштувати» → /account/style. */
export function StyleAccountBlock() {
  const count = choiceCount(useStylePreferences());
  return (
    <section
      className={`${styles.favorites} ${styles.personalBlock}`}
      aria-labelledby="account-style"
    >
      <h2 id="account-style" className={styles.favoritesTitle}>
        {t.accountTitle}
      </h2>
      <p className={styles.count}>
        {count === 0 ? t.accountHintEmpty : t.accountHint(count)}
      </p>
      <Link
        to="/account/style"
        className={styles.goldLink}
        onClick={dismissStyleOffer}
      >
        {t.configure}
      </Link>
    </section>
  );
}
