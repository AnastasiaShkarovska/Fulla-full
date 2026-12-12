import { themeTexts as t } from "../../shared/messages";
import { ThemeSwitcher } from "../../shared/theme/ThemeSwitcher";
import styles from "./AccountPage.module.css";

/** «Налаштування» on /account: «Тема сайту» (saved to the account, GET / PATCH /api/me/settings). */
export function ThemeAccountBlock() {
  return (
    <section
      className={`${styles.favorites} ${styles.personalBlock}`}
      aria-labelledby="account-settings"
    >
      <h2 id="account-settings" className={styles.favoritesTitle}>
        {t.settingsTitle}
      </h2>
      <ThemeSwitcher />
    </section>
  );
}
