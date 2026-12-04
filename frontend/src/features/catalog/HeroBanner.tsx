import { useCallback, useEffect, useRef, type RefObject } from "react";
import { preload } from "react-dom";
import { Link, useLocation } from "react-router";
import mainPng from "../../assets/hero/fulla-hero-layer-main.png";
import mainWebp from "../../assets/hero/fulla-hero-layer-main.webp";
import { withFilterParams } from "../../shared/filterLinks";
import { catalogTexts as t } from "../../shared/messages.uk";
import { revealDelay, useReveal } from "../../shared/reveal";
import {
  heroCoverDistance,
  heroFoldProgress,
  heroPhotoFadeDistance,
} from "./heroFold";
import { HeroCarousel } from "./HeroCarousel";
import styles from "./CatalogPage.module.css";

/**
 * Hero banner of the home page: the whole block is a link to /feed. The photo fills the block
 * (object-fit: cover); a light veil (CSS ::after) lies between it and the real HTML text: the
 * h1 and «Почати свайпати» (a span styled as a button, because the whole banner is already the
 * link and a link may not contain a button).
 *
 * While the page scrolls, the outer block (.hero) sticks under the compact header and the
 * content after it (.overHero in CatalogPage) slides over it. The progress 0…1 (top of the page
 * → banner fully covered) goes to --hero-progress and CSS fades the banner from it. The outer
 * block also carries the entrance animation, so the two never fight over transform/opacity.
 * With prefers-reduced-motion the banner is an ordinary static block.
 *
 * Since 2026-12-04 the hedgehog is slide 1 of a carousel (HeroCarousel.tsx); slides 2–7
 * advertise brands. The outer block, its scroll fade and entrance stay here, around all slides.
 */
export function HeroBanner() {
  // The photo is the first thing the banner paints: fetch it early.
  preload(mainWebp, { as: "image", type: "image/webp", fetchPriority: "high" });

  const ref = useRef<HTMLDivElement | null>(null);
  // Entrance: the banner block rises into place.
  const revealBanner = useReveal<HTMLDivElement>(revealDelay.banner, true);
  const heroRef = useCallback(
    (element: HTMLDivElement | null) => {
      ref.current = element;
      return revealBanner(element);
    },
    [revealBanner],
  );
  useHeroFold(ref);

  return (
    <div ref={heroRef} className={styles.hero}>
      <HeroCarousel hedgehog={<HedgehogSlide />} />
    </div>
  );
}

/** Slide 1: the hedgehog, «Свайпай і знаходь своє» and «Почати свайпати»; the whole slide is the link. */
function HedgehogSlide() {
  // The swipe feed opens with the catalogue's current filters (shared through the URL).
  const { search } = useLocation();

  return (
    <Link to={withFilterParams("/feed", search)} className={styles.banner}>
        <div className={styles.bannerCard} aria-hidden="true">
          <div className={styles.bannerPhotoSway}>
            <picture>
              <source srcSet={mainWebp} type="image/webp" />
              <img
                className={styles.bannerCardImage}
                src={mainPng}
                alt=""
                decoding="async"
              />
            </picture>
          </div>
        </div>
        <div className={styles.bannerContent}>
          <h1 className={styles.bannerTitle}>
            <span className={styles.bannerTitleLine}>
              {t.bannerTitleLines[0]}
            </span>{" "}
            <span className={styles.bannerTitleLine}>
              {t.bannerTitleLines[1]}
            </span>
          </h1>
          <span className={styles.bannerButton}>{t.bannerCta}</span>
        </div>
    </Link>
  );
}

/**
 * Writes the progress (heroFold.ts) to --hero-progress on the hero block: one passive scroll
 * (and resize) listener, read at most once per animation frame, no React state, so scrolling
 * re-renders nothing. The distance is measured from the content after the hero (its next
 * sibling, .overHero) to the line where the hero sticks (its CSS `top`); measured every frame,
 * so a header that changes height or a resize never leaves it stale. With
 * prefers-reduced-motion the variable is removed (CSS ignores it too).
 */
function useHeroFold(ref: RefObject<HTMLElement | null>) {
  useEffect(() => {
    const element = ref.current;
    if (element === null) return;
    const reduce =
      typeof window.matchMedia === "function"
        ? window.matchMedia("(prefers-reduced-motion: reduce)")
        : null;
    let frame = 0;
    function update() {
      frame = 0;
      if (element === null) return;
      if (reduce?.matches) {
        element.style.removeProperty("--hero-progress");
        element.style.removeProperty("--hero-photo-progress");
        return;
      }
      const content = element.nextElementSibling;
      const stickyTop = Number.parseFloat(getComputedStyle(element).top) || 0;
      const distance =
        content === null
          ? element.offsetHeight
          : heroCoverDistance(
              content.getBoundingClientRect().top + window.scrollY,
              stickyTop,
            );
      const progress = heroFoldProgress(window.scrollY, distance);
      element.style.setProperty("--hero-progress", progress.toFixed(4));
      // The photo fades on its own, shorter scale (heroPhotoFadeDistance).
      const photoProgress = heroFoldProgress(
        window.scrollY,
        heroPhotoFadeDistance(element.offsetHeight, distance),
      );
      element.style.setProperty(
        "--hero-photo-progress",
        photoProgress.toFixed(4),
      );
    }
    function schedule() {
      if (frame === 0) frame = requestAnimationFrame(update);
    }
    update();
    window.addEventListener("scroll", schedule, { passive: true });
    window.addEventListener("resize", schedule, { passive: true });
    reduce?.addEventListener("change", schedule);
    return () => {
      window.removeEventListener("scroll", schedule);
      window.removeEventListener("resize", schedule);
      reduce?.removeEventListener("change", schedule);
      if (frame !== 0) cancelAnimationFrame(frame);
    };
  }, [ref]);
}
