import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type RefObject,
} from "react";
import { preload } from "react-dom";
import { Link, useLocation } from "react-router";
import mainPng from "../../assets/hero/fulla-hero-layer-main.png";
import mainWebp from "../../assets/hero/fulla-hero-layer-main.webp";
import bgWebp from "../../assets/hero/fulla-hero-layer-bg.webp";
import { withFilterParams } from "../../shared/filterLinks";
import { catalogTexts as t } from "../../shared/messages.uk";
import { revealDelay, useReveal } from "../../shared/reveal";
import styles from "./CatalogPage.module.css";

/**
 * Hero banner of the home page: the whole block is a link to /feed. A photo "swipes" left and
 * right over a light background (CSS animation, transform only). Real HTML text sits on top of
 * it, centred: the h1, the subtitle and «Почати свайпати» (a span styled as a button, because
 * the whole banner is already the link and a link may not contain a button). A light veil
 * (CSS ::after) lies between the photo and the text so the dark text reads. With
 * prefers-reduced-motion the photo stands still; off screen the animation is paused.
 */
export function HeroBanner() {
  // The background layer is the first thing the banner paints: fetch it early.
  preload(bgWebp, { as: "image", type: "image/webp", fetchPriority: "high" });

  const ref = useRef<HTMLAnchorElement>(null);
  const onScreen = useOnScreen(ref);

  // Entrance: the banner block rises into place; the card layer keeps its own animation.
  const revealBanner = useReveal<HTMLAnchorElement>(revealDelay.banner, true);
  const bannerRef = useCallback(
    (element: HTMLAnchorElement | null) => {
      ref.current = element;
      return revealBanner(element);
    },
    [revealBanner],
  );
  // The swipe feed opens with the catalogue's current filters (shared through the URL).
  const { search } = useLocation();

  return (
    <Link
      ref={bannerRef}
      to={withFilterParams("/feed", search)}
      className={styles.banner}
      data-animation={onScreen ? "running" : "paused"}
    >
      <div className={styles.bannerCard} aria-hidden="true">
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
      <div className={styles.bannerContent}>
        <h1 className={styles.bannerTitle}>
          <span className={styles.bannerTitleLine}>
            {t.bannerTitleLines[0]}
          </span>{" "}
          <span className={styles.bannerTitleLine}>
            {t.bannerTitleLines[1]}
          </span>
        </h1>
        <p className={styles.bannerSubtitle}>{t.bannerSubtitle}</p>
        <span className={styles.bannerButton}>{t.bannerCta}</span>
      </div>
    </Link>
  );
}

/** True while the element is (partly) in the viewport; true where IntersectionObserver is missing. */
function useOnScreen(ref: RefObject<Element | null>): boolean {
  const [onScreen, setOnScreen] = useState(true);
  useEffect(() => {
    const element = ref.current;
    if (element === null || typeof IntersectionObserver === "undefined") return;
    const observer = new IntersectionObserver(([entry]) => {
      if (entry !== undefined) setOnScreen(entry.isIntersecting);
    });
    observer.observe(element);
    return () => observer.disconnect();
  }, [ref]);
  return onScreen;
}
