import { forYouTexts as t } from "../../shared/messages";
import { SavedProductsTitle } from "../../shared/SavedProducts/SavedProducts";
import { ForYou } from "./ForYou";
import styles from "./FavoritesPage.module.css";

/**
 * /for-you: «Для тебе» as its own page (the side menu's row leads here); the same rows are
 * also the second tab of «Вподобане» (/favorites?tab=for-you).
 */
export function ForYouPage() {
  return (
    <div className={styles.page}>
      <SavedProductsTitle
        titleId="for-you-title"
        title={t.forYouTab}
        count={0}
      />
      <div className={styles.panel}>
        <ForYou hiddenTitle={false} />
      </div>
    </div>
  );
}
