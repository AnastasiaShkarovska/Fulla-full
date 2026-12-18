import { useState, type FormEvent, type ReactNode } from "react";
import { Link, useParams } from "react-router";
import { useDocumentTitle } from "../../shared/documentTitle";
import {
  INFO_SLUGS,
  infoTexts as t,
  returnsTexts,
  type InfoSlug,
} from "../../shared/messages";
import { useAppConfig } from "../../shared/appConfig";
import { NotFoundPage } from "../../shared/NotFoundPage";
import styles from "./InfoPage.module.css";
import { Bonuses, BonusesView } from "./Bonuses";

export function isInfoSlug(value: string | undefined): value is InfoSlug {
  return (INFO_SLUGS as readonly (string | undefined)[]).includes(value);
}

/** The link of an /info page: the side menu and anywhere else that lists them. */
export function infoPath(slug: InfoSlug): string {
  return `/info/${slug}`;
}

/**
 * /info/:slug — «Контакти», «Гарантії», «Обмін і повернення», «Доставка і оплата», «Бонуси»,
 * «Подарункові сертифікати», «Умови використання сайту», «Політика приватності», «Відстежити
 * посилку»: placeholders from one table (infoTexts), «Сторінка в розробці» at the end. An
 * unknown slug is the app's 404.
 */
export function InfoPage() {
  const { slug } = useParams();
  const config = useAppConfig();
  if (!isInfoSlug(slug)) return <NotFoundPage />;
  if (slug === "bonuses") {
    // ADR-0033: bonuses are FULLA's money, hidden while its own discounts are off.
    if (config.isPending) return null;
    if (config.data?.platformFundedDiscounts !== true) return <NotFoundPage />;
  }
  return (
    <InfoPageView
      slug={slug}
      bonuses={slug === "bonuses" ? <Bonuses /> : undefined}
    />
  );
}

/** One /info page (the tests render it in node). */
export function InfoPageView({
  slug,
  bonuses,
}: {
  slug: InfoSlug;
  /** /info/bonuses: the account or the rules (Bonuses); a guest's rules when omitted. */
  bonuses?: ReactNode;
}) {
  const page = t.pages[slug];
  useDocumentTitle(page.title);
  return (
    <article className={styles.page} aria-labelledby="info-title">
      <h1 id="info-title" className={styles.title}>
        {page.title}
      </h1>
      {/* «Бонуси»: the real account (or the rules for a guest) instead of the stub. */}
      {slug !== "bonuses" &&
        page.body.map((paragraph) => (
          <p key={paragraph} className={styles.text}>
            {paragraph}
          </p>
        ))}
      {slug === "contacts" && (
        <address className={styles.contacts}>
          <span>
            {t.contactsEmailLabel}:{" "}
            <a href={`mailto:${t.contactsEmail}`}>{t.contactsEmail}</a>
          </span>
          <span>{t.contactsPlace}</span>
        </address>
      )}
      {slug === "bonuses" &&
        (bonuses ?? <BonusesView state={{ kind: "guest" }} />)}
      {slug === "tracking" && <TrackingForm />}
      {/* «Обмін і повернення» (ADR-0034): the rules above, the request on /returns. */}
      {slug === "returns" && (
        <Link to="/returns" className={styles.returnsLink}>
          {returnsTexts.infoLink}
        </Link>
      )}
      {slug !== "bonuses" && slug !== "returns" && (
        <p className={styles.soon}>{t.inProgress}</p>
      )}
    </article>
  );
}

/** «Номер ТТН» + «Відстежити»: for now only says the status is coming. */
function TrackingForm() {
  const [sent, setSent] = useState(false);
  const submit = (event: FormEvent) => {
    event.preventDefault();
    setSent(true);
  };
  return (
    <form className={styles.form} onSubmit={submit}>
      <label className={styles.label}>
        {t.trackingLabel}
        <input
          className={styles.input}
          name="ttn"
          inputMode="numeric"
          autoComplete="off"
        />
      </label>
      <button type="submit" className={styles.button}>
        {t.trackingSubmit}
      </button>
      <p className={styles.status} role="status">
        {sent ? t.trackingSoon : ""}
      </p>
    </form>
  );
}
