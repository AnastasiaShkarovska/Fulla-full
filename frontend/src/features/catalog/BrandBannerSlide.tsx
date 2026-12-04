import { useState, type CSSProperties } from "react";
import { Link } from "react-router";
import { recordBrandClick } from "../../shared/brandClicks";
import { catalogTexts as t } from "../../shared/messages.uk";
import type { BrandBannerSlide as Slide } from "./brandBanner";
import { monogram } from "./brandGrid";
import { brandHref } from "./catalog";
import styles from "./BrandBannerSlide.module.css";

/** Product photos side by side on a wide slide (CSS shows one on a narrow slide). */
const PHOTOS_SHOWN = 2;

/**
 * A brand's slide of the hero carousel (HeroCarousel.tsx): a solid block in the brand's colour
 * that fills its parent. A photo that fails to load leaves and the next takes its place; when
 * none is left: the campaign photo → the logo → the monogram.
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

/**
 * The slide without the images that failed to load: the other product photos close up; with
 * none left the campaign photo or the logo shows, and without them the monogram.
 */
export function withoutFailed(
  slide: Slide,
  failed: ReadonlySet<string>,
): Slide {
  const usable = (url: string | null) =>
    url !== null && !failed.has(url) ? url : null;
  return {
    ...slide,
    productPhotos: slide.productPhotos.filter(
      (photo) => !failed.has(photo.photoUrl),
    ),
    photoUrl: usable(slide.photoUrl),
    logoUrl: usable(slide.logoUrl),
  };
}

/**
 * Hook-free markup of a slide: the big name and «Переглянути бренд» (→ /?brand=<key>) on the
 * left, «Колекція: …» at the bottom left (only with a collection); on the right the brand's
 * product photos (2 side by side, 1 on a narrow slide, the whole height), else the campaign
 * photo, else the logo (its monogram without one). The text and the button take white or black
 * by contrast with the background (brandBanner.ts).
 */
export function BrandBannerSlideView({
  slide,
  onImageError = () => {},
}: {
  slide: Slide;
  onImageError?: (url: string) => void;
}) {
  return (
    <div
      className={styles.slide}
      data-photos={slide.productPhotos.length > 0 || undefined}
      style={
        {
          "--banner-bg": slide.background,
          "--banner-fg": slide.foreground,
        } as CSSProperties
      }
    >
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

        {slide.collection !== null && (
          <p className={styles.collection}>
            <span>{t.brandBannerCollection}</span>
            <strong className={styles.collectionName}>
              {slide.collection}
            </strong>
          </p>
        )}

        <SlideMedia slide={slide} onImageError={onImageError} />
      </div>
    </div>
  );
}

function SlideMedia({
  slide,
  onImageError,
}: {
  slide: Slide;
  onImageError: (url: string) => void;
}) {
  const { photoUrl, logoUrl, productPhotos } = slide;
  if (productPhotos.length > 0)
    return (
      <div className={styles.productPhotos}>
        {productPhotos.slice(0, PHOTOS_SHOWN).map((photo) => (
          <img
            key={photo.id}
            className={styles.productPhoto}
            src={photo.photoUrl}
            alt={photo.name}
            loading={slide.eagerPhotos ? undefined : "lazy"}
            decoding="async"
            referrerPolicy="no-referrer"
            draggable={false}
            onError={() => onImageError(photo.photoUrl)}
          />
        ))}
      </div>
    );
  if (photoUrl !== null)
    return (
      <div className={`${styles.media} ${styles.mediaPhoto}`}>
        <img
          className={styles.photo}
          src={photoUrl}
          alt={t.brandCampaignAlt(slide.label)}
          loading="lazy"
          decoding="async"
          referrerPolicy="no-referrer"
          onError={() => onImageError(photoUrl)}
        />
      </div>
    );
  if (logoUrl !== null)
    return (
      <div className={`${styles.media} ${styles.mediaLogo}`}>
        <img
          className={styles.logo}
          src={logoUrl}
          alt={t.brandLogoAlt(slide.label)}
          loading="lazy"
          decoding="async"
          referrerPolicy="no-referrer"
          onError={() => onImageError(logoUrl)}
        />
      </div>
    );
  return (
    <div className={`${styles.media} ${styles.mediaLogo}`} aria-hidden="true">
      <span className={styles.monogram}>{monogram(slide.label)}</span>
    </div>
  );
}

/** Letters in the longest word of a name: the big name is sized to keep it on one line. */
export function longestWord(name: string): number {
  return Math.max(1, ...name.split(/\s+/u).map((word) => [...word].length));
}
