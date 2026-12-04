import {
  useEffect,
  useMemo,
  useRef,
  useState,
  type KeyboardEvent,
  type ReactNode,
  type TouchEvent,
} from "react";
import { Link } from "react-router";
import { useQuery } from "@tanstack/react-query";
import { useReducedMotion } from "motion/react";
import { getBrands } from "../../api/client";
import { isFeedLoading, useFeed } from "../../shared/feedQuery";
import { catalogTexts as t } from "../../shared/messages.uk";
import { brandsQueryKey } from "./BrandTiles";
import {
  brandFeedHref,
  heroBrandSlides,
  nextSlide,
  previousSlide,
  scheduleAutoplay,
  slideForKey,
  slideForSwipe,
  type HeroBrandSlide,
} from "./heroCarousel";
import bannerStyles from "./CatalogPage.module.css";
import styles from "./HeroCarousel.module.css";

/**
 * The hero of the home page as a carousel: slide 1 is the hedgehog banner (given as `hedgehog`,
 * unchanged), slides 2–7 advertise the six brands with the most Published cards with a photo
 * (heroCarousel.ts). The brand slides come once GET /api/brands and the whole feed are in;
 * until then the hedgehog is alone.
 */
export function HeroCarousel({ hedgehog }: { hedgehog: ReactNode }) {
  const feed = useFeed();
  const brands = useQuery({ queryKey: brandsQueryKey, queryFn: getBrands });
  const feedReady = feed.isSuccess && !isFeedLoading(feed.data);
  const slides = useMemo(
    () =>
      feedReady && brands.isSuccess
        ? heroBrandSlides(brands.data, feed.data.items)
        : [],
    [feedReady, brands.isSuccess, brands.data, feed.data],
  );
  return <HeroCarouselView hedgehog={hedgehog} brands={slides} />;
}

/**
 * The carousel itself. Slides lie on top of each other and cross-fade (0.6s); auto-advance every
 * 6 seconds round and round, paused under the cursor and while the keyboard focus is inside, the
 * 6 seconds start anew after every switch, none with prefers-reduced-motion. «‹ ›» on the edges
 * and dots at the bottom; ← → while the focus is in it; a finger swipe on a phone (the arrows
 * are hidden there).
 */
export function HeroCarouselView({
  hedgehog,
  brands,
}: {
  hedgehog: ReactNode;
  brands: readonly HeroBrandSlide[];
}) {
  const count = 1 + brands.length;
  const [current, setCurrent] = useState(0);
  const index = current % count;
  const [hovered, setHovered] = useState(false);
  const [focused, setFocused] = useState(false);
  // Bumped by every manual switch, so even a click on the current dot starts the 6 s anew.
  const [restart, setRestart] = useState(0);
  const reducedMotion = useReducedMotion() === true;
  const paused = hovered || focused;
  const rootRef = useRef<HTMLDivElement | null>(null);
  const touch = useRef<{ x: number; y: number } | null>(null);

  useEffect(
    () =>
      scheduleAutoplay({ paused, reducedMotion, count }, () =>
        setCurrent((value) => nextSlide(value % count, count)),
      ),
    [index, paused, reducedMotion, count, restart],
  );

  function go(next: number) {
    // The focus never stays in a slide that turns inert: it moves to the carousel.
    const root = rootRef.current;
    const focus = document.activeElement;
    if (
      root !== null &&
      focus !== null &&
      root.contains(focus) &&
      focus.closest("[data-hero-slide]") !== null
    ) {
      root.focus();
    }
    setCurrent(next);
    setRestart((value) => value + 1);
  }

  function onKeyDown(event: KeyboardEvent<HTMLDivElement>) {
    const next = slideForKey(event.key, index, count);
    if (next === null) return;
    event.preventDefault();
    go(next);
  }

  function onTouchStart(event: TouchEvent<HTMLDivElement>) {
    const point = event.touches[0];
    touch.current =
      point === undefined ? null : { x: point.clientX, y: point.clientY };
  }

  function onTouchEnd(event: TouchEvent<HTMLDivElement>) {
    const start = touch.current;
    const point = event.changedTouches[0];
    touch.current = null;
    if (start === null || point === undefined) return;
    const next = slideForSwipe(
      point.clientX - start.x,
      point.clientY - start.y,
      index,
      count,
    );
    if (next !== null) go(next);
  }

  const slides: ReactNode[] = [
    hedgehog,
    ...brands.map((brand) => <BrandSlide key={brand.key} brand={brand} />),
  ];

  return (
    <div
      ref={rootRef}
      className={styles.carousel}
      role="region"
      aria-roledescription="карусель"
      aria-label={t.heroCarouselLabel}
      tabIndex={-1}
      onKeyDown={onKeyDown}
      onMouseEnter={() => setHovered(true)}
      onMouseLeave={() => setHovered(false)}
      // Paused by the keyboard focus only: a mouse click on an arrow does not stop it.
      onFocus={(event) => {
        if (isKeyboardFocus(event.target)) setFocused(true);
      }}
      onBlur={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget as Node | null))
          setFocused(false);
      }}
      onTouchStart={onTouchStart}
      onTouchEnd={onTouchEnd}
    >
      {/* Read out only when the buyer switches; never while it turns by itself. */}
      <div className={styles.slides} aria-live={paused ? "polite" : "off"}>
        {slides.map((slide, position) => {
          const active = position === index;
          return (
            <div
              key={position === 0 ? "hedgehog" : brands[position - 1]!.key}
              className={styles.slide}
              data-hero-slide={position + 1}
              data-active={active}
              role="group"
              aria-roledescription="слайд"
              aria-label={t.heroSlideLabel(position + 1, count)}
              aria-hidden={!active}
              inert={!active}
            >
              {slide}
            </div>
          );
        })}
      </div>

      {count > 1 && (
        <div className={styles.controls}>
          <button
            type="button"
            className={`${styles.arrow} ${styles.arrowPrevious}`}
            aria-label={t.heroPrevious}
            onClick={() => go(previousSlide(index, count))}
          >
            <ArrowIcon direction="left" />
          </button>
          <button
            type="button"
            className={`${styles.arrow} ${styles.arrowNext}`}
            aria-label={t.heroNext}
            onClick={() => go(nextSlide(index, count))}
          >
            <ArrowIcon direction="right" />
          </button>
          <div className={styles.dots}>
            {slides.map((_, position) => (
              <button
                key={position}
                type="button"
                className={styles.dot}
                data-active={position === index}
                aria-label={t.heroDot(position + 1)}
                aria-current={position === index ? "true" : undefined}
                onClick={() => go(position)}
              />
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

/**
 * Slides 2–7: on the light background of the hedgehog slide, the brand's name and «Свайпай
 * колекцію бренду» on the left in the banner's face, the gold «Свайпати <бренд>» under them (a
 * link to /feed?brand=<key>), 2–3 of its photos on the right (one on a phone).
 */
function BrandSlide({ brand }: { brand: HeroBrandSlide }) {
  const name = brand.name.toLocaleUpperCase("uk");
  return (
    <div className={`${bannerStyles.banner} ${styles.brandSlide}`}>
      <div className={styles.brandPhotos} aria-hidden="true">
        {brand.photos.map((photo) => (
          <img
            key={photo.id}
            className={styles.brandPhoto}
            src={photo.photoUrl}
            alt=""
            loading="lazy"
            decoding="async"
            // A photo that fails to load leaves; the others take its room.
            onError={(event) => {
              event.currentTarget.hidden = true;
            }}
          />
        ))}
      </div>
      <div className={styles.brandText}>
        <h2 className={`${bannerStyles.bannerTitle} ${styles.brandTitle}`}>
          {name}
        </h2>
        <p className={styles.brandSubtitle}>{t.heroBrandSubtitle}</p>
        <Link
          to={brandFeedHref(brand.key)}
          className={`${bannerStyles.bannerButton} ${styles.brandButton}`}
        >
          {t.heroBrandCta(name)}
        </Link>
      </div>
    </div>
  );
}

/** Did the focus come from the keyboard (:focus-visible)? Unknown selector: yes. */
function isKeyboardFocus(element: Element): boolean {
  try {
    return element.matches(":focus-visible");
  } catch {
    return true;
  }
}

/** «‹» / «›»: a thin dark chevron. */
function ArrowIcon({ direction }: { direction: "left" | "right" }) {
  return (
    <svg
      className={styles.arrowIcon}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.5"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      focusable="false"
    >
      <path d={direction === "left" ? "M15 5l-7 7 7 7" : "M9 5l7 7-7 7"} />
    </svg>
  );
}
