import type { FeedCard } from "../../api/types";
import { withUtm } from "../../shared/links";
import { BrandSiteButton } from "./BrandSiteButton";
import styles from "./FeedPage.module.css";

/**
 * Under the swipe card: «На сайт бренду ↗» as wide as the card — the current product on the
 * brand's site. It is outside the card, so it never starts a swipe; data-no-swipe keeps the
 * feed's keys (← → O) off it. Without a product URL the row stays, empty, so the layout does
 * not jump.
 */
export function BrandLine({
  card,
}: {
  card: Pick<FeedCard, "name" | "brandName" | "productUrl">;
}) {
  const hasUrl = withUtm(card.productUrl) !== null;
  return (
    <div className={styles.brandLine} aria-hidden={hasUrl ? undefined : true}>
      {hasUrl && <BrandSiteButton card={card} />}
    </div>
  );
}
