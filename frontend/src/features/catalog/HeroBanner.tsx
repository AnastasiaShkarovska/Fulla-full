import { useCallback, useEffect, useRef, type RefObject } from "react";
import { preload } from "react-dom";
import { Link, useLocation } from "react-router";
import mainPng from "../../assets/hero/fulla-hero-layer-main.png";
import mainWebp from "../../assets/hero/fulla-hero-layer-main.webp";
import { withFilterParams } from "../../shared/filterLinks";
import { catalogTexts as t } from "../../shared/messages.uk";
import { revealDelay, useReveal } from "../../shared/reveal";
import { HERO_FOLD_SHARE, heroFoldProgress } from "./heroFold";
import styles from "./CatalogPage.module.css";

/**
 * Hero banner of the home page: the whole block is a link to /feed. The photo fills the block
 * (object-fit: cover); a light veil (CSS ::after) lies between it and the real HTML text: the
 * h1 and «Почати свайпати» (a span styled as a button, because the whole banner is already the
 * link and a link may not contain a button).
 *
 * While the page scrolls, the banner folds: its progress 0…1 goes to --hero-progress and CSS
 * computes the clip-path, the photo's parallax and the text's scale and fade from it. With
 * prefers-reduced-motion the banner stays still.
 */
export function HeroBanner() {
  // The photo is the first thing the banner paints: fetch it early.
  preload(mainWebp, { as: "image", type: "image/webp", fetchPriority: "high" });

  const ref = useRef<HTMLAnchorElement | null>(null);
  // Entrance: the banner block rises into place.
  const revealBanner = useReveal<HTMLAnchorElement>(revealDelay.banner, true);
  const bannerRef = useCallback(
    (element: HTMLAnchorElement | null) => {
      ref.current = element;
      return revealBanner(element);
    },
    [revealBanner],
  );
  useHeroFold(ref);
  // The swipe feed opens with the catalogue's current filters (shared through the URL).
  const { search } = useLocation();

  return (
    <Link
      ref={bannerRef}
      to={withFilterParams("/feed", search)}
      className={styles.banner}
    >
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
 * Writes the fold progress (heroFold.ts) to --hero-progress on the banner: one passive scroll
 * (and resize) listener, read at most once per animation frame, no React state, so scrolling
 * re-renders nothing. With prefers-reduced-motion the variable is removed (CSS ignores it too).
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
        return;
      }
      const progress = heroFoldProgress(
        window.scrollY,
        element.offsetHeight * HERO_FOLD_SHARE,
      );
      element.style.setProperty("--hero-progress", progress.toFixed(4));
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
