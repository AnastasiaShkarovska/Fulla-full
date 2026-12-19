import { commonTexts } from "../../shared/messages";
import {
  useEffect,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
  type KeyboardEvent,
  type ReactNode,
  type TouchEvent,
  type TransitionEvent,
} from "react";
import { useQuery } from "@tanstack/react-query";
import { useReducedMotion } from "motion/react";
import { getBrands } from "../../api/client";
import { isFeedLoading, useFeed } from "../../shared/feedQuery";
import { catalogTexts as t } from "../../shared/messages";
import { BrandBannerSlide } from "./BrandBannerSlide";
import type { BrandBannerSlide as BrandSlideData } from "./brandBanner";
import { brandsQueryKey } from "./BrandTiles";
import { useRewards } from "../../shared/rewards";
import { rewardsTexts } from "../../shared/messages";
import {
  heroSlidesWithLead,
  scheduleAutoplay,
  settleTrack,
  slideAtTrack,
  slideForKey,
  slideForSwipe,
  trackPosition,
  trackSlides,
} from "./heroSlides";
import styles from "./HeroCarousel.module.css";

/**
 * The hero of the home page as a carousel: slide 1 is the hedgehog banner (given as `hedgehog`,
 * unchanged), slides 2–7 advertise the six brands with the most Published cards with a photo
 * (heroSlides.ts), each a BrandBannerSlide: one photo over the whole slide, the brand's big
 * name, «Переглянути». The brand slides come once GET /api/brands and the whole feed are in; until then the
 * hedgehog is alone.
 */
export function HeroCarousel({ hedgehog }: { hedgehog: ReactNode }) {
  const feed = useFeed();
  const brands = useQuery({ queryKey: brandsQueryKey, queryFn: getBrands });
  // ADR-0037: «Бренд тижня» is the first slide, before the hedgehog, for its 5 days.
  const brandOfWeek = useRewards().data?.brandOfWeek?.brandName ?? null;
  const feedReady = feed.isSuccess && !isFeedLoading(feed.data);
  const slides = useMemo(
    () =>
      feedReady && brands.isSuccess
        ? heroSlidesWithLead(
            brands.data,
            feed.data.items,
            brandOfWeek,
            rewardsTexts.brandOfWeek,
            rewardsTexts.viewBrand,
          )
        : { lead: null, brands: [] },
    [feedReady, brands.isSuccess, brands.data, feed.data, brandOfWeek],
  );
  return (
    <HeroCarouselView
      hedgehog={hedgehog}
      lead={slides.lead}
      brands={slides.brands}
    />
  );
}

/**
 * The carousel itself. The slides lie in a row: the current one leaves a piece of the next one
 * on the right, and the row slides by one in 500 ms (none with prefers-reduced-motion). Endless:
 * after the last slide comes the first (the hedgehog), before the first the last; the row holds
 * copies of the edge slides (trackSlides), slides onto a copy in the same direction and then
 * jumps to the real slide without animation (settleTrack), so it never runs back through them.
 * Auto-advance every 6 seconds round and round, paused under the cursor and while the keyboard
 * focus is inside, the 6 seconds start anew after every switch, none with prefers-reduced-motion.
 * «› ‹» as white squares one over the other at the right edge, dots at the bottom; ← → while the
 * focus is in it; a finger swipe on a phone (the arrows stay there too, 44px).
 */
export function HeroCarouselView({
  hedgehog,
  lead = null,
  brands,
}: {
  hedgehog: ReactNode;
  /** ADR-0037: «Бренд тижня», shown before the hedgehog; null = none. */
  lead?: BrandSlideData | null;
  brands: readonly BrandSlideData[];
}) {
  // The slides in order: «Бренд тижня» (if any), the hedgehog, the brands.
  const brandSlides = lead === null ? brands : [lead, ...brands];
  const hedgehogAt = lead === null ? 0 : 1;
  const count = 1 + brands.length + (lead === null ? 0 : 1);
  // The place in the track (heroSlides.ts trackSlides): 1 = the hedgehog; 0 and > count are copies.
  const [position, setPosition] = useState(1);
  // False for the one frame of the jump from a copy to its real slide.
  const [animate, setAnimate] = useState(true);
  const positionRef = useRef(position);
  positionRef.current = position;
  // A step asked for during the jump: made as soon as the animation is back.
  const pendingStep = useRef<number | null>(null);
  const index = slideAtTrack(position, count);
  const [hovered, setHovered] = useState(false);
  const [focused, setFocused] = useState(false);
  // Bumped by every manual switch, so even a click on the current dot starts the 6 s anew.
  const [restart, setRestart] = useState(0);
  const reducedMotion = useReducedMotion() === true;
  const paused = hovered || focused;
  const rootRef = useRef<HTMLDivElement | null>(null);
  const touch = useRef<{ x: number; y: number } | null>(null);

  useEffect(
    () => scheduleAutoplay({ paused, reducedMotion, count }, () => step(1)),
    // `step` reads the position from a ref: it never goes stale.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [index, paused, reducedMotion, count, restart],
  );

  /** From a copy to its real slide, without animation. */
  function jump(target: number) {
    setAnimate(false);
    setPosition(target);
  }

  // On a copy: the jump once the slide is over (transitionend); this timer only in case that
  // never comes (a hidden tab).
  useEffect(() => {
    const target = settleTrack(position, count);
    if (target === null) return;
    const timer = setTimeout(() => jump(target), 700);
    return () => clearTimeout(timer);
  }, [position, count]);

  // The jump is painted: the slide animation is back on, then a step asked for meanwhile.
  useEffect(() => {
    if (animate) return;
    let second = 0;
    const first = requestAnimationFrame(() => {
      second = requestAnimationFrame(() => {
        setAnimate(true);
        const pending = pendingStep.current;
        pendingStep.current = null;
        if (pending !== null) setPosition((value) => value + pending);
      });
    });
    return () => {
      cancelAnimationFrame(first);
      cancelAnimationFrame(second);
    };
  }, [animate]);

  function onTransitionEnd(event: TransitionEvent<HTMLDivElement>) {
    if (event.target !== event.currentTarget) return;
    const target = settleTrack(positionRef.current, count);
    if (target !== null) jump(target);
  }

  /** One slide on (+1) or back (−1), round and round. */
  function step(direction: 1 | -1) {
    if (count < 2) return;
    const now = positionRef.current;
    const settled = settleTrack(now, count);
    if (reducedMotion) {
      // No slide to watch: straight to the real slide, never through a copy.
      setPosition(trackPosition(slideAtTrack(now + direction, count), count));
    } else if (settled !== null) {
      // Still on a copy: jump first, then slide on from the real slide.
      pendingStep.current = direction;
      jump(settled);
    } else if (!animate) {
      pendingStep.current = direction;
    } else {
      setPosition(now + direction);
    }
  }

  /** The focus never stays in a slide that turns inert: it moves to the carousel. */
  function releaseFocus() {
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
  }

  /** A manual step: «›» / «‹», ← →, a swipe. The 6 seconds start anew. */
  function manualStep(direction: 1 | -1) {
    releaseFocus();
    step(direction);
    setRestart((value) => value + 1);
  }

  /** A dot: straight to that slide. */
  function goTo(target: number) {
    releaseFocus();
    setPosition(trackPosition(target, count));
    setRestart((value) => value + 1);
  }

  function onKeyDown(event: KeyboardEvent<HTMLDivElement>) {
    if (slideForKey(event.key, index, count) === null) return;
    event.preventDefault();
    manualStep(event.key === "ArrowRight" ? 1 : -1);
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
    const deltaX = point.clientX - start.x;
    if (slideForSwipe(deltaX, point.clientY - start.y, index, count) === null)
      return;
    // A finger move to the left = the next slide.
    manualStep(deltaX < 0 ? 1 : -1);
  }

  const slideKeys = brandSlides.map((brand) => brand.key);
  slideKeys.splice(hedgehogAt, 0, "hedgehog");
  const slides: ReactNode[] = brandSlides.map((brand) => (
    <BrandBannerSlide key={brand.key} slide={brand} />
  ));
  slides.splice(hedgehogAt, 0, hedgehog);

  return (
    <div
      ref={rootRef}
      className={styles.carousel}
      // With arrows the slides keep their text clear of «‹» (--hero-arrow-clearance).
      data-arrows={count > 1 ? "" : undefined}
      role="region"
      aria-roledescription={commonTexts.carousel}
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
      <div className={styles.viewport}>
        <div
          className={styles.track}
          style={
            {
              "--index": count < 2 ? 0 : position,
            } as CSSProperties
          }
          data-animate={animate}
          aria-live={paused ? "polite" : "off"}
          onTransitionEnd={onTransitionEnd}
        >
          {trackSlides(count).map((slide, place) => {
            const copy = count > 1 && (place === 0 || place > count);
            const key = slideKeys[slide]!;
            if (copy) {
              // A copy of an edge slide: only seen while the row slides round, never read out
              // or focused.
              return (
                <div
                  key={`copy-${place}-${key}`}
                  className={styles.slide}
                  data-hero-copy={slide + 1}
                  data-hedgehog={slide === hedgehogAt ? "" : undefined}
                  aria-hidden="true"
                  inert
                >
                  {slides[slide]}
                </div>
              );
            }
            const active = slide === index;
            return (
              <div
                key={key}
                className={styles.slide}
                data-hero-slide={slide + 1}
                data-hedgehog={slide === hedgehogAt ? "" : undefined}
                data-active={active}
                role="group"
                aria-roledescription={commonTexts.slide}
                aria-label={t.heroSlideLabel(slide + 1, count)}
                aria-hidden={!active}
                inert={!active}
              >
                {slides[slide]}
              </div>
            );
          })}
        </div>
      </div>

      {count > 1 && (
        <div className={styles.controls}>
          <div className={styles.arrows}>
            {/* «‹» at the left edge, «›» at the right one: the same order for Tab. */}
            <button
              type="button"
              className={styles.arrow}
              data-side="left"
              aria-label={t.heroPrevious}
              onClick={() => manualStep(-1)}
            >
              <ArrowIcon direction="left" />
            </button>
            <button
              type="button"
              className={styles.arrow}
              data-side="right"
              aria-label={t.heroNext}
              onClick={() => manualStep(1)}
            >
              <ArrowIcon direction="right" />
            </button>
          </div>
          <div className={styles.dots}>
            {slides.map((_, position) => (
              <button
                key={position}
                type="button"
                className={styles.dot}
                data-active={position === index}
                aria-label={t.heroDot(position + 1)}
                aria-current={position === index ? "true" : undefined}
                onClick={() => goTo(position)}
              />
            ))}
          </div>
        </div>
      )}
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

/** «‹» / «›»: a thin dark chevron in a white square. */
function ArrowIcon({ direction }: { direction: "left" | "right" }) {
  return (
    <svg
      className={styles.arrowIcon}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.25"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      focusable="false"
    >
      <path d={direction === "left" ? "M15 5l-7 7 7 7" : "M9 5l7 7-7 7"} />
    </svg>
  );
}
