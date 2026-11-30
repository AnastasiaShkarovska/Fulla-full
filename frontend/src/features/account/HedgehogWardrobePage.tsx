import { useEffect } from "react";
import { Link } from "react-router";
import { BuyerAvatar } from "../../shared/BuyerAvatar/BuyerAvatar";
import { buyerProfileTexts as t } from "../../shared/messages.uk";
import styles from "./AccountPage.module.css";

/**
 * /account/hedgehog: «Гардероб їжачка». A placeholder until the wardrobe is ready — the big
 * hedgehog, «Скоро…» and the way back. Reached only through RequireBuyer, like /account.
 */
export function HedgehogWardrobePage() {
  useEffect(() => {
    document.title = t.wardrobePageTitle;
  }, []);
  return <HedgehogWardrobeView />;
}

/** Hook-free markup (rendered by the tests without a DOM). */
export function HedgehogWardrobeView() {
  return (
    <section className={styles.page} aria-labelledby="wardrobe-title">
      <div className={styles.card}>
        <div className={styles.hero}>
          <BuyerAvatar size={180} />
          <h1 id="wardrobe-title" className={styles.title}>
            {t.wardrobeTitle}
          </h1>
          <p className={styles.soon}>{t.wardrobeSoon}</p>
        </div>
        <Link to="/account" className={styles.primary}>
          {t.backToAccount}
        </Link>
      </div>
    </section>
  );
}
