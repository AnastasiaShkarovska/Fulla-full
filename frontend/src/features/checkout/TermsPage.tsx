import styles from "../../shared/cart/shop.module.css";
import { useDocumentTitle } from "../../shared/documentTitle";
import { termsPageTexts, termsTexts as t } from "../../shared/messages";

/**
 * /terms (ADR-0029): a TEMPLATE of the purchase terms. A draft that needs a lawyer before any
 * real sale: the seller, returns, the public offer and personal data must be written by one.
 * Always reachable (the checkbox on /checkout links here), even while checkout is off.
 */
export function TermsPage() {
  useDocumentTitle(`${t.title} — FULLA`);
  return (
    <article
      className={`${styles.page} ${styles.narrow}`}
      aria-labelledby="terms-title"
    >
      <h1 id="terms-title" className={styles.title}>
        {t.title}
      </h1>
      <p className={styles.draft} role="note">
        {t.draft}
      </p>
      <div className={styles.prose}>
        {termsPageTexts.sections.map((section) => (
          <section key={section.title}>
            <h2>{section.title}</h2>
            <p>{section.body}</p>
          </section>
        ))}
      </div>
    </article>
  );
}
