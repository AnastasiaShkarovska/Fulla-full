import { useQuery } from "@tanstack/react-query";
import { useState, type ReactNode } from "react";
import { Link } from "react-router";
import { getBrands, getFeedPage } from "../../api/client";
import type { BrandSummary, PublicCard } from "../../api/types";
import { useDocumentTitle } from "../../shared/documentTitle";
import { HedgehogIcon } from "../../shared/HedgehogIcon";
import {
  CheckIcon,
  ChevronDownIcon,
  CloseIcon,
  HeartIcon,
  MedalIcon,
  PlusTryOnIcon,
  StoreIcon,
  SwipeIcon,
} from "../../shared/icons";
import { sellTexts as t } from "../../shared/messages";
import { formatPrice } from "../../shared/price";
import { loginPath } from "../buyer-auth/loginTabs";
import { isSafeImageUrl } from "../catalog/brandGrid";
import { BrandTile, brandsQueryKey } from "../catalog/BrandTiles";
import { Section } from "./Section";
import styles from "./SellPage.module.css";

/** «Як це працює» of the hero scrolls here. */
const HOW_ID = "how";
/** A few cards, not the whole feed: the picture needs one photo that loads. */
const DEMO_CARDS = 8;

type DemoCard = Pick<PublicCard, "id" | "name" | "priceUah" | "photoUrl">;

/** /sell: «Продавати на FULLA», the page for brands; its buttons lead to the brand's login. */
export function SellPage() {
  useDocumentTitle(t.pageTitle);
  const brands = useQuery({ queryKey: brandsQueryKey, queryFn: getBrands });
  const cards = useQuery({
    queryKey: ["sell", "demo-cards"],
    queryFn: () => getFeedPage(null, DEMO_CARDS),
    staleTime: Infinity,
  });
  // A photo that does not load gives its place to the next card's.
  const [failed, setFailed] = useState(0);
  const safe = (cards.data?.items ?? []).filter((card) =>
    isSafeImageUrl(card.photoUrl),
  );
  return (
    <SellPageView
      brands={brands.data ?? []}
      card={safe[failed] ?? null}
      onPhotoError={() => setFailed((count) => count + 1)}
    />
  );
}

export interface SellPageViewProps {
  brands: readonly BrandSummary[];
  /** The product of the hero's picture; null → a neutral placeholder. */
  card: DemoCard | null;
  onPhotoError?: () => void;
}

export function SellPageView({
  brands,
  card,
  onPhotoError,
}: SellPageViewProps) {
  const register = loginPath("brand");
  // Only brands with products; those with a logo first.
  const shown = brands
    .filter((brand) => brand.productCount > 0)
    .sort((a, b) => Number(b.logoUrl !== null) - Number(a.logoUrl !== null));

  return (
    <div className={styles.page}>
      <meta name="description" content={t.metaDescription} />

      <section className={styles.hero} aria-labelledby="sell-title">
        <div className={styles.heroText}>
          <p className={styles.pill}>
            <HedgehogIcon className={styles.pillIcon} />
            {t.pill}
          </p>
          <h1 id="sell-title" className={styles.title}>
            {t.titleStart} <span className={styles.gold}>{t.titleGold}</span>
          </h1>
          <p className={styles.lead}>{t.lead}</p>
          <ul className={styles.points}>
            {t.points.map((point) => (
              <li key={point}>
                <CheckIcon />
                {point}
              </li>
            ))}
          </ul>
          <div className={styles.actions}>
            <Link to={register} className={styles.cta}>
              {t.cta} <span aria-hidden="true">→</span>
            </Link>
            <a href={`#${HOW_ID}`} className={styles.textLink}>
              {t.howLink}
            </a>
          </div>
        </div>
        <HeroPicture card={card} onPhotoError={onPhotoError} />
      </section>

      <Section id="why" title={t.whyTitle}>
        <ul className={styles.why}>
          <WhyCard icon={<SwipeIcon />} {...t.why.swipe} />
          <WhyCard icon={<PlusTryOnIcon />} {...t.why.tryOn} />
          <WhyCard icon={<MedalIcon />} {...t.why.visible} />
          <WhyCard icon={<StoreIcon />} {...t.why.cabinet} />
        </ul>
      </Section>

      <Section id={HOW_ID} title={t.howTitle}>
        <ol className={styles.steps}>
          {t.steps.map((step, index) => (
            <li key={step.title}>
              <span className={styles.number} aria-hidden="true">
                {`0${index + 1}`}
              </span>
              <h3 className={styles.cardTitle}>{step.title}</h3>
              <p className={styles.cardText}>{step.text}</p>
            </li>
          ))}
        </ol>
      </Section>

      <Section id="terms" title={t.termsTitle}>
        <ul className={styles.terms}>
          {t.terms.map((term) => (
            <li key={term.title}>
              <CheckIcon />
              <div>
                <h3 className={styles.cardTitle}>{term.title}</h3>
                <p className={styles.cardText}>{term.text}</p>
              </div>
            </li>
          ))}
        </ul>
      </Section>

      {shown.length > 0 && (
        <Section id="brands" title={t.brandsTitle}>
          <ul className={styles.brands}>
            {shown.map((brand) => (
              <li key={brand.key}>
                <BrandTile
                  option={{
                    key: brand.key,
                    label: brand.name,
                    count: brand.productCount,
                  }}
                  logoUrl={
                    brand.logoUrl !== null && isSafeImageUrl(brand.logoUrl)
                      ? brand.logoUrl
                      : null
                  }
                  logoBackground={brand.logoBackground}
                />
              </li>
            ))}
          </ul>
        </Section>
      )}

      <Section id="faq" title={t.faqTitle}>
        <div className={styles.faq}>
          {t.faq.map((item) => (
            <details key={item.question}>
              <summary>
                {item.question}
                <ChevronDownIcon />
              </summary>
              <p>{item.answer}</p>
            </details>
          ))}
        </div>
      </Section>

      <section className={styles.final} aria-labelledby="sell-final-title">
        <h2 id="sell-final-title" className={styles.finalTitle}>
          {t.finalTitle}
        </h2>
        <Link to={register} className={styles.finalCta}>
          {t.cta}
        </Link>
      </section>
    </div>
  );
}

function WhyCard({
  icon,
  title,
  text,
}: {
  icon: ReactNode;
  title: string;
  text: string;
}) {
  return (
    <li>
      <span className={styles.whyIcon}>{icon}</span>
      <h3 className={styles.cardTitle}>{title}</h3>
      <p className={styles.cardText}>{text}</p>
    </li>
  );
}

/**
 * The hero's picture: a small phone with a swiped card, and the brand cabinet's note over it.
 * Decoration only (aria-hidden, nothing to press), so not the shared ProductCard.
 */
function HeroPicture({
  card,
  onPhotoError,
}: {
  card: DemoCard | null;
  onPhotoError?: () => void;
}) {
  return (
    <div className={styles.picture} aria-hidden="true">
      <div className={styles.phone}>
        <div className={styles.deck}>
          <div className={styles.nextCard}>
            <HedgehogIcon />
          </div>
          <div className={styles.swipeCard}>
            <div className={styles.photo}>
              {card !== null ? (
                <img
                  key={card.id}
                  src={card.photoUrl}
                  alt=""
                  decoding="async"
                  referrerPolicy="no-referrer"
                  onError={onPhotoError}
                />
              ) : (
                <HedgehogIcon />
              )}
            </div>
            <p className={styles.caption}>
              <span className={styles.captionName}>
                {card?.name ?? t.demo.productName}
              </span>
              {card !== null && <span>· {formatPrice(card.priceUah)}</span>}
            </p>
          </div>
        </div>
        <div className={styles.swipeButtons}>
          <span>
            <CloseIcon />
          </span>
          <span className={styles.like}>
            <HeartIcon />
          </span>
        </div>
      </div>
      <div className={styles.note}>
        <p className={styles.noteTitle}>{t.demo.cabinet}</p>
        <p>{t.demo.likes}</p>
        <p>{t.demo.orders}</p>
        <p>{t.demo.week}</p>
        <p className={styles.noteExample}>{t.demo.example}</p>
      </div>
    </div>
  );
}
