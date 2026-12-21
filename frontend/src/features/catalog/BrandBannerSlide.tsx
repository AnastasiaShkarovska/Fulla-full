import { useState, type CSSProperties } from "react";
import { Link } from "react-router";
import { recordBrandClick } from "../../shared/brandClicks";
import { CrownIcon, SwipeIcon } from "../../shared/icons";
import { swipeHrefForBrand } from "../../shared/CatalogMenu/catalogMenuRules";
import { catalogTexts as t, rewardsTexts } from "../../shared/messages";
import {
  photosBySize,
  photoTooSmall,
  type BrandBannerSlide as Slide,
} from "./brandBanner";
import { brandHref } from "./catalog";
import styles from "./BrandBannerSlide.module.css";

/** Photo cards beside the cherry panel: two different photos of the brand. */
export const HERO_PHOTO_CARDS = 2;

/**
 * A brand's slide of the hero carousel (HeroCarousel.tsx), filling its parent: a cherry panel
 * with the text and, beside it (above it on a phone), the brand's photos — its own choice
 * (`slide.own`, ADR-0032: WIDE one photo over the whole part, PAIR two cards) or AUTO's two
 * photo cards. If one of the brand's own photos fails to load, the slide falls back to AUTO.
 * An AUTO photo that fails to load gives way to the next of `slide.photos`; with none left the
 * slide shows the brand's colour. An AUTO photo too small for its card (photoTooSmall) goes to
 * the end of the queue and the next one takes its card; when all are too small the largest stay
 * (photosBySize). The cards always show different photos (cardPhotos).
 */
export function BrandBannerSlide({ slide }: { slide: Slide }) {
  const [failed, setFailed] = useState<ReadonlySet<string>>(new Set());
  const [tooSmall, setTooSmall] = useState<ReadonlyMap<string, number>>(
    new Map(),
  );
  const shown = withoutFailed(slide, failed);
  return (
    <BrandBannerSlideView
      slide={{ ...shown, photos: photosBySize(shown.photos, tooSmall) }}
      onImageError={(url) => setFailed((set) => new Set(set).add(url))}
      onImageLoad={(url, image) => {
        // The brand's own photos are shown as they are: no size queue.
        if (shown.own !== null) return;
        const small = photoTooSmall(
          image.naturalWidth,
          coverWidth(image),
          window.devicePixelRatio,
        );
        if (small && !tooSmall.has(url)) {
          setTooSmall((map) => new Map(map).set(url, image.naturalWidth));
        }
      }}
    />
  );
}

/** The width a whole photo (contain) takes on screen: its box, or less for a tall photo. */
export function shownWidth(image: {
  clientWidth: number;
  clientHeight: number;
  naturalWidth: number;
  naturalHeight: number;
}): number {
  if (image.naturalHeight <= 0) return image.clientWidth;
  return Math.min(
    image.clientWidth,
    (image.clientHeight * image.naturalWidth) / image.naturalHeight,
  );
}

/** The width a photo is drawn at in its card (cover): the card's, or more for a wide photo. */
export function coverWidth(image: {
  clientWidth: number;
  clientHeight: number;
  naturalWidth: number;
  naturalHeight: number;
}): number {
  if (image.naturalHeight <= 0) return image.clientWidth;
  return Math.max(
    image.clientWidth,
    (image.clientHeight * image.naturalWidth) / image.naturalHeight,
  );
}

/** The photos of the cards: the first HERO_PHOTO_CARDS different ones, in their order. */
export function cardPhotos(photos: readonly string[]): string[] {
  return [...new Set(photos)].slice(0, HERO_PHOTO_CARDS);
}

/**
 * The slide without the photos that failed to load; the brand's own choice goes (AUTO takes
 * over) as soon as one of its photos fails.
 */
export function withoutFailed(
  slide: Slide,
  failed: ReadonlySet<string>,
): Slide {
  const ownFailed =
    slide.own !== null && slide.own.photos.some((url) => failed.has(url));
  return {
    ...slide,
    photos: slide.photos.filter((url) => !failed.has(url)),
    own: ownFailed ? null : slide.own,
  };
}

/**
 * Hook-free markup of a slide with a photo: a solid cherry panel (~42% on the left of a wide
 * slide, the lower ~40% of a narrow one) with the big name, the collection (only when there is
 * one), a light «СВАЙПАТИ» (→ /feed?brand=<key>) and «Усі речі бренду →» (→ /?brand=<key>); the rest of the slide (above the
 * strip on a phone) is a flat warm cream with two photo cards side by side, centred: the first
 * two different photos of `slide.photos` (cardPhotos), 3:4, rounded, each photo covering its
 * card (faces kept in) under its own warm cream veil. One photo left: one card of the same
 * size in the middle. Without a photo: the brand's colour, the text in white or black by
 * contrast with it (brandBanner.ts). No logo.
 */
export function BrandBannerSlideView({
  slide,
  onImageError = () => {},
  onImageLoad = () => {},
}: {
  slide: Slide;
  onImageError?: (url: string) => void;
  onImageLoad?: (url: string, image: HTMLImageElement) => void;
}) {
  const own = slide.own;
  const cards = own !== null ? [...own.photos] : cardPhotos(slide.photos);
  // The brand's own photos keep their true colours: no warm veil (ADR-0032).
  const warm = own === null;
  return (
    <div
      className={styles.slide}
      data-photo={cards.length > 0 ? "" : undefined}
      data-hero-mode={own === null ? "auto" : own.layout}
      style={
        {
          "--banner-bg": slide.background,
          "--banner-fg": slide.foreground,
        } as CSSProperties
      }
    >
      {own?.layout === "wide" && (
        <div className={styles.photoArea} data-layout="wide">
          <img
            className={styles.widePhoto}
            src={own.photos[0]}
            alt={t.brandBannerPhotoAlt(slide.label)}
            loading={slide.eagerPhoto ? undefined : "lazy"}
            decoding="async"
            referrerPolicy="no-referrer"
            draggable={false}
            onError={() => onImageError(own.photos[0]!)}
            onLoad={(event) => onImageLoad(own.photos[0]!, event.currentTarget)}
          />
        </div>
      )}
      {own?.layout !== "wide" && cards.length > 0 && (
        <div className={styles.photoArea} data-cards={cards.length}>
          {cards.map((photo, index) => (
            // A new card for the next photo (key), so a failed one's state never carries over.
            <div key={photo} className={styles.card}>
              <img
                className={
                  warm ? styles.photo : `${styles.photo} ${styles.photoTrue}`
                }
                src={photo}
                // The second card is the same collection again: no second announcement.
                alt={index === 0 ? t.brandBannerPhotoAlt(slide.label) : ""}
                aria-hidden={index === 0 ? undefined : "true"}
                loading={slide.eagerPhoto ? undefined : "lazy"}
                decoding="async"
                referrerPolicy="no-referrer"
                draggable={false}
                onError={() => onImageError(photo)}
                onLoad={(event) => onImageLoad(photo, event.currentTarget)}
              />
              {/* A warm cream veil over the card's photo (multiply): a cool grey studio wall
                  turns warm, the clothes keep their colour. Not over the brand's own photos. */}
              {warm && <span className={styles.photoWarm} aria-hidden="true" />}
            </div>
          ))}
        </div>
      )}
      <div className={styles.inner}>
        <div className={styles.text}>
          {slide.ribbon !== undefined && (
            <p className={styles.ribbon}>
              <CrownIcon className={styles.ribbonIcon} />
              <span>{slide.ribbon}</span>
            </p>
          )}
          {slide.logo !== undefined && (
            // ADR-0037: «Бренд тижня» shows the brand's logo over its name.
            <span className={styles.logoBox}>
              <img
                className={styles.logo}
                src={slide.logo}
                alt={rewardsTexts.brandOfWeekLogo(slide.label)}
                decoding="async"
                referrerPolicy="no-referrer"
                draggable={false}
              />
            </span>
          )}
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
          {/* «СВАЙПАТИ» (the swipe feed of only this brand) and, beside it (under it on a
              narrow phone), «Усі речі бренду →» (the brand's page; «Дивитись бренд →» on the
              «Бренд тижня» slide). */}
          <div className={styles.actions}>
            <Link
              to={swipeHrefForBrand(slide.key)}
              className={styles.cta}
              aria-label={t.brandBannerSwipeLabel(slide.label)}
              data-brand-swipe=""
              onClick={() => recordBrandClick(slide.key)}
            >
              <SwipeIcon className={styles.ctaIcon} />
              {t.brandBannerSwipe}
            </Link>
            <Link
              to={brandHref(slide.key)}
              className={styles.allLink}
              aria-label={
                slide.cta === undefined
                  ? t.brandBannerAllLabel(slide.label, slide.count)
                  : `${slide.cta} ${slide.label}`
              }
              data-brand-all=""
              // The brand page starts at its top, like «← Увесь каталог».
              onClick={() => {
                recordBrandClick(slide.key);
                window.scrollTo({ top: 0 });
              }}
            >
              {slide.cta ?? t.brandBannerAll}
              <span aria-hidden="true">→</span>
            </Link>
          </div>
        </div>
      </div>
    </div>
  );
}

/** Letters in the longest word of a name: the big name is sized to keep it on one line. */
export function longestWord(name: string): number {
  return Math.max(1, ...name.split(/\s+/u).map((word) => [...word].length));
}
