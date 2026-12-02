import { useEffect, useRef, type SyntheticEvent } from "react";
import type { FeedCard } from "../../api/types";
import { ExternalLinkIcon } from "../../shared/icons";
import { recordBrandClick } from "../../shared/brandClicks";
import { withUtm } from "../../shared/links";
import { feedTexts as t } from "../../shared/messages.uk";
import styles from "./FeedPage.module.css";

/** Events that start a drag of the swipe card (motion listens natively on the card). */
const DRAG_START_EVENTS = ["pointerdown", "mousedown", "touchstart"] as const;

/**
 * «На сайт бренду ↗» under the swipe card (BrandLine): the current product's page via withUtm,
 * in a new tab. It never starts a swipe, never likes / skips, never flips and never marks the
 * card viewed: pointer and touch starts and clicks stop at the link, and data-no-swipe keeps the
 * feed's keys off it. Nothing without a product URL.
 */
export function BrandSiteButton({
  card,
}: {
  card: Pick<FeedCard, "name" | "brandName" | "productUrl">;
}) {
  const ref = useRef<HTMLAnchorElement>(null);
  const href = withUtm(card.productUrl);

  useEffect(() => {
    const link = ref.current;
    if (link === null) return;
    const stop = (event: Event) => event.stopPropagation();
    for (const type of DRAG_START_EVENTS) link.addEventListener(type, stop);
    return () => {
      for (const type of DRAG_START_EVENTS)
        link.removeEventListener(type, stop);
    };
  }, [href]);

  if (href === null) return null;
  return (
    <BrandSiteLink
      linkRef={ref}
      href={href}
      label={t.toBrandSiteLabel(card.name, card.brandName)}
      onOpen={() => recordBrandClick(card.brandName)}
    />
  );
}

/** Hook-free markup (rendered by the tests without a DOM). */
export function BrandSiteLink({
  href,
  label,
  linkRef,
  onOpen,
}: {
  href: string;
  label: string;
  linkRef?: React.Ref<HTMLAnchorElement>;
  /** The brand site is opened: counts a click on the brand (popularity of the tiles). */
  onOpen?: () => void;
}) {
  const stop = (event: SyntheticEvent) => event.stopPropagation();
  return (
    <a
      ref={linkRef}
      className={styles.brandSiteButton}
      href={href}
      target="_blank"
      rel="noopener noreferrer"
      aria-label={label}
      title={label}
      // Keeps the card from treating the tap as a click (flip / select) and the drag off it.
      onClick={(event) => {
        stop(event);
        onOpen?.();
      }}
      onPointerDown={stop}
      draggable={false}
      data-no-swipe=""
    >
      <ExternalLinkIcon className={styles.brandSiteIcon} aria-hidden="true" />
      {t.toBrandSite}
    </a>
  );
}
