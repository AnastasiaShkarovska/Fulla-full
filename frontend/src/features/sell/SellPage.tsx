import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { Link } from "react-router";
import { getFeedPage } from "../../api/client";
import type { PublicCard } from "../../api/types";
import { useDocumentTitle } from "../../shared/documentTitle";
import { HedgehogIcon } from "../../shared/HedgehogIcon";
import { ChevronDownIcon, HeartIcon } from "../../shared/icons";
import { sellTexts as t } from "../../shared/messages";
import { formatPrice } from "../../shared/price";
import { loginPath } from "../buyer-auth/loginTabs";
import { isSafeImageUrl } from "../catalog/brandGrid";
import { Section } from "./Section";
import styles from "./SellPage.module.css";

/** «Як це працює» of the hero scrolls here. */
const HOW_ID = "how";
/** One short page of the feed: enough for the six photos, with a reserve for broken ones. */
const DEMO_CARDS = 24;

export type DemoCard = Pick<
  PublicCard,
  "id" | "name" | "brandName" | "priceUah" | "photoUrl"
>;

/**
 * The cards of the pictures: only with a photo that can load; first one card of every brand,
 * then the rest, so the page does not show one brand six times.
 */
export function demoCards(
  items: readonly DemoCard[],
  failed: ReadonlySet<string>,
): DemoCard[] {
  const usable = items.filter(
    (card) => isSafeImageUrl(card.photoUrl) && !failed.has(card.id),
  );
  const brands = new Set<string>();
  const first: DemoCard[] = [];
  const rest: DemoCard[] = [];
  for (const card of usable) {
    (brands.has(card.brandName) ? rest : first).push(card);
    brands.add(card.brandName);
  }
  return [...first, ...rest];
}

/** /sell: «Продавати на FULLA», the page for brands; its buttons lead to the brand's login. */
export function SellPage() {
  useDocumentTitle(t.pageTitle);
  const cards = useQuery({
    queryKey: ["sell", "demo-cards"],
    queryFn: () => getFeedPage(null, DEMO_CARDS),
    staleTime: Infinity,
  });
  // A photo that does not load gives its place to the next card's.
  const [failed, setFailed] = useState<ReadonlySet<string>>(new Set());
  return (
    <SellPageView
      cards={demoCards(cards.data?.items ?? [], failed)}
      onPhotoError={(id) => setFailed((ids) => new Set(ids).add(id))}
    />
  );
}

export interface SellPageViewProps {
  /** Products of the catalogue for the pictures; a missing one → the hedgehog. */
  cards: readonly DemoCard[];
  onPhotoError?: (id: string) => void;
}

export function SellPageView({ cards, onPhotoError }: SellPageViewProps) {
  const register = loginPath("brand");
  const photo = (index: number) => (
    <Photo card={cards[index]} onError={onPhotoError} />
  );
  const main = cards[0];
  const ordered = cards[5] ?? main;

  return (
    <div className={`${styles.page} ${styles.sell}`}>
      <meta name="description" content={t.metaDescription} />

      <div>
        <section className={styles.hero} aria-labelledby="sell-title">
          <div className={styles.heroText}>
            <h1 id="sell-title" className={styles.title}>
              {t.title}
            </h1>
            <p className={styles.lead}>{t.lead}</p>
            <div className={styles.actions}>
              <Link to={register} className={styles.cta}>
                {t.cta}
              </Link>
              <a href={`#${HOW_ID}`} className={styles.textLink}>
                {t.howLink}
              </a>
            </div>
          </div>
          {/* Decoration (nothing to press), so not the shared ProductCard. */}
          <div className={styles.fan} aria-hidden="true">
            <div className={styles.fanLeft}>{photo(1)}</div>
            <div className={styles.fanMain}>
              {photo(0)}
              <p className={styles.caption}>
                <span className={styles.captionName}>
                  {main?.name ?? t.demo.productName}
                </span>
                {main !== undefined && (
                  <span className={styles.captionPrice}>
                    {formatPrice(main.priceUah)}
                  </span>
                )}
              </p>
              <span className={styles.like}>
                <HeartIcon />
              </span>
            </div>
            <div className={styles.fanRight}>{photo(2)}</div>
          </div>
        </section>

        <ul className={styles.facts}>
          {t.facts.map((fact) => (
            <li key={fact}>{fact}</li>
          ))}
        </ul>
      </div>

      <Section id={HOW_ID} title={t.howTitle}>
        <ol className={styles.steps}>
          {t.steps.map((step, index) => (
            <li key={step.title}>
              <div className={styles.stepPicture} aria-hidden="true">
                {index === 0 && (
                  <dl className={styles.profile}>
                    {t.demo.profile.map((row) => (
                      <div key={row.label}>
                        <dt>{row.label}</dt>
                        <dd>{row.value}</dd>
                      </div>
                    ))}
                  </dl>
                )}
                {index === 1 && (
                  <div className={styles.products}>
                    <div>{photo(3)}</div>
                    <div>{photo(4)}</div>
                    <span className={styles.add}>+</span>
                  </div>
                )}
                {index === 2 && (
                  <div className={styles.order}>
                    <div className={styles.orderPhoto}>
                      <Photo card={ordered} onError={onPhotoError} />
                    </div>
                    <div className={styles.orderText}>
                      <b>{t.demo.order}</b>
                      <span className={styles.captionName}>
                        {ordered?.name ?? t.demo.productName}
                      </span>
                      <span>
                        {ordered !== undefined &&
                          `${formatPrice(ordered.priceUah)}, `}
                        {t.demo.paid}
                      </span>
                    </div>
                  </div>
                )}
              </div>
              <h3 className={styles.stepTitle}>
                {`${index + 1}. ${step.title}`}
              </h3>
              <p className={styles.cardText}>{step.text}</p>
            </li>
          ))}
        </ol>
      </Section>

      <Section id="duties" title={t.dutiesTitle}>
        <div className={styles.duties}>
          {[t.duties.fulla, t.duties.brand].map((side) => (
            <div key={side.title}>
              <h3 className={styles.dutiesTitle}>{side.title}</h3>
              <ul>
                {side.items.map((item) => (
                  <li key={item}>{item}</li>
                ))}
              </ul>
            </div>
          ))}
        </div>
      </Section>

      <div className={styles.questions}>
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
      </div>

      <section className={styles.final} aria-labelledby="sell-final-title">
        <div>
          <h2 id="sell-final-title" className={styles.finalTitle}>
            {t.finalTitle}
          </h2>
          <Link to={register} className={styles.cta}>
            {t.cta}
          </Link>
        </div>
        <HedgehogIcon className={styles.finalHedgehog} />
      </section>
    </div>
  );
}

/** A product's photo filling its box; the hedgehog while there is none. */
function Photo({
  card,
  onError,
}: {
  card: DemoCard | undefined;
  onError?: (id: string) => void;
}) {
  return (
    <span className={styles.photo}>
      {card === undefined ? (
        <HedgehogIcon className={styles.noPhoto} />
      ) : (
        <img
          key={card.id}
          className={styles.photoImage}
          src={card.photoUrl}
          alt=""
          decoding="async"
          referrerPolicy="no-referrer"
          onError={() => onError?.(card.id)}
        />
      )}
    </span>
  );
}
