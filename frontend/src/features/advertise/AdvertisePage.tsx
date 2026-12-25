import type { ReactNode } from "react";
import { AD_FORMATS, type AdFormat } from "../../api/types";
import { useDocumentTitle } from "../../shared/documentTitle";
import {
  CheckIcon,
  GridIcon,
  HangerIcon,
  MegaphoneIcon,
  StoreIcon,
  SwipeIcon,
} from "../../shared/icons";
import { advertiseTexts as t } from "../../shared/messages";
import { Section } from "../sell/Section";
import sell from "../sell/SellPage.module.css";
import { AdvertiseForm } from "./AdvertiseForm";
import styles from "./AdvertisePage.module.css";

/** «Залишити заявку» of the hero scrolls here. */
const FORM_ID = "request";

const FORMAT_ICONS: Record<AdFormat, ReactNode> = {
  HOME_BANNER: <StoreIcon />,
  FEED_BOOST: <SwipeIcon />,
  WEEKLY_LOOK: <HangerIcon />,
  MENU_SELECTION: <GridIcon />,
  INSTAGRAM: <MegaphoneIcon strokeWidth={1.5} />,
};

/** /advertise: «Реклама на FULLA», in the style of /sell (its stylesheet and Section). */
export function AdvertisePage() {
  useDocumentTitle(`${t.pageTitle} — FULLA`);
  return (
    <div className={sell.page}>
      <meta name="description" content={t.metaDescription} />

      <section className={styles.hero} aria-labelledby="advertise-title">
        <h1 id="advertise-title" className={styles.title}>
          {t.title}
        </h1>
        <p className={styles.lead}>{t.lead}</p>
        <a href={`#${FORM_ID}`} className={sell.finalCta}>
          {t.cta}
        </a>
      </section>

      <Section id="formats" title={t.formatsTitle}>
        <ul className={`${sell.why} ${styles.formats}`}>
          {AD_FORMATS.map((format) => (
            <li key={format}>
              <span className={sell.whyIcon}>{FORMAT_ICONS[format]}</span>
              <h3 className={sell.cardTitle}>{t.formats[format].title}</h3>
              <p className={sell.cardText}>{t.formats[format].text}</p>
              <p className={styles.price}>{t.price}</p>
            </li>
          ))}
        </ul>
      </Section>

      <Section id="audience" title={t.audienceTitle}>
        <CheckedCards items={t.audience} />
      </Section>

      <Section id="terms" title={t.termsTitle}>
        <CheckedCards items={t.terms} />
      </Section>

      <Section id={FORM_ID} title={t.formTitle}>
        <AdvertiseForm />
      </Section>
    </div>
  );
}

function CheckedCards({
  items,
}: {
  items: readonly { title: string; text: string }[];
}) {
  return (
    <ul className={sell.terms}>
      {items.map((item) => (
        <li key={item.title}>
          <CheckIcon />
          <div>
            <h3 className={sell.cardTitle}>{item.title}</h3>
            <p className={sell.cardText}>{item.text}</p>
          </div>
        </li>
      ))}
    </ul>
  );
}
