import { useState, type CSSProperties } from "react";
import { Link } from "react-router";
import { recordBrandClick } from "../../shared/brandClicks";
import { catalogTexts as t } from "../../shared/messages.uk";
import type { BrandBannerSlide as Slide } from "./brandBanner";
import { brandHref } from "./catalog";
import styles from "./BrandBannerSlide.module.css";

/**
 * A brand's slide of the hero carousel (HeroCarousel.tsx), filling its parent: one photo over
 * the whole slide with the text on it. A photo that fails to load gives way to the next of
 * `slide.photos`; with none left the slide shows the brand's colour.
 */
export function BrandBannerSlide({ slide }: { slide: Slide }) {
  const [failed, setFailed] = useState<ReadonlySet<string>>(new Set());
  return (
    <BrandBannerSlideView
      slide={withoutFailed(slide, failed)}
      onImageError={(url) => setFailed((set) => new Set(set).add(url))}
    />
  );
}

/** The slide without the photos that failed to load. */
export function withoutFailed(
  slide: Slide,
  failed: ReadonlySet<string>,
): Slide {
  return { ...slide, photos: slide.photos.filter((url) => !failed.has(url)) };
}

/**
 * Hook-free markup of a slide: the first of `slide.photos` covers it under a dark shade, with
 * the big name, the collection (only when there is one) and «Переглянути» (→ /?brand=<key>) in
 * white on the left (at the bottom on a narrow slide). Without a photo: the brand's colour,
 * the text in white or black by contrast with it (brandBanner.ts). No logo.
 */
export function BrandBannerSlideView({
  slide,
  onImageError = () => {},
}: {
  slide: Slide;
  onImageError?: (url: string) => void;
}) {
  const photo = slide.photos[0];
  return (
    <div
      className={styles.slide}
      data-photo={photo !== undefined ? "" : undefined}
      style={
        {
          "--banner-bg": slide.background,
          "--banner-fg": slide.foreground,
        } as CSSProperties
      }
    >
      {photo !== undefined && (
        <>
          <img
            // A new element for the next photo, so the failed one's state never carries over.
            key={photo}
            className={styles.photo}
            src={photo}
            alt={t.brandBannerPhotoAlt(slide.label)}
            loading={slide.eagerPhoto ? undefined : "lazy"}
            decoding="async"
            referrerPolicy="no-referrer"
            draggable={false}
            onError={() => onImageError(photo)}
          />
          <div className={styles.shade} aria-hidden="true" />
        </>
      )}
      <div className={styles.inner}>
        <div className={styles.text}>
          <h2
            className={styles.name}
            style={
              { "--name-longest": longestWord(slide.label) } as CSSProperties
            }
          >
            {slide.label}
          </h2>
          {slide.collection !== null && (
            <p className={styles.collection}>{slide.collection}</p>
          )}
          <Link
            to={brandHref(slide.key)}
            className={styles.cta}
            aria-label={t.brandBannerCtaLabel(slide.label, slide.count)}
            // The brand page starts at its top, like «← Увесь каталог».
            onClick={() => {
              recordBrandClick(slide.key);
              window.scrollTo({ top: 0 });
            }}
          >
            {t.brandBannerCta}
          </Link>
        </div>
      </div>
    </div>
  );
}

/** Letters in the longest word of a name: the big name is sized to keep it on one line. */
export function longestWord(name: string): number {
  return Math.max(1, ...name.split(/\s+/u).map((word) => [...word].length));
}
