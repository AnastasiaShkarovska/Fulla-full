import styles from "../../shared/cart/shop.module.css";
import { useAppConfig } from "../../shared/appConfig";
import { formatOrderDate } from "../../shared/cart/OrderDetailsView";
import { useDocumentTitle } from "../../shared/documentTitle";
import {
  brandTermsTexts as b,
  termsPageTexts,
  termsTexts as t,
} from "../../shared/messages";

/**
 * /terms (ADR-0029): a TEMPLATE of the purchase terms. A draft that needs a lawyer before any
 * real sale: the seller, returns, the public offer and personal data must be written by one.
 * Always reachable (the checkbox on /checkout links here), even while checkout is off.
 * ADR-0033: plus a draft of the terms for brands (free until `fulla.commission.free-until`).
 */
export function TermsPage() {
  useDocumentTitle(`${t.title} — FULLA`);
  const freeUntil = useAppConfig().data?.freeUntil ?? null;
  return (
    <TermsView
      freeUntil={freeUntil === null ? null : formatOrderDate(freeUntil)}
    />
  );
}

/** The page without hooks (the tests render it in node). */
export function TermsView({ freeUntil }: { freeUntil: string | null }) {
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
        <section id="brands" aria-labelledby="brand-terms-title">
          <h2 id="brand-terms-title">{b.title}</h2>
          <p>
            <strong>{b.free(freeUntil)}</strong> {b.notice}
          </p>
          <p>{b.money}</p>
          <p>{b.discounts}</p>
        </section>
      </div>
    </article>
  );
}
