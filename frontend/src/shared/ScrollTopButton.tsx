import { useEffect, useState } from "react";
import { ChevronUpIcon } from "./icons";
import { headerTexts as t } from "./messages";
import styles from "./ScrollTopButton.module.css";

/** How far down the page (px) before the arrow shows. */
export const SCROLL_TOP_AFTER = 400;

/** Whether the arrow shows at this scroll position. */
export function showsScrollTop(scrollY: number): boolean {
  return scrollY > SCROLL_TOP_AFTER;
}

/**
 * The round arrow bottom right: back to the top of the page. Only after scrolling down a little,
 * so it never stands over a short page; smooth unless the system asks for reduced motion.
 */
export function ScrollTopButton() {
  const [shown, setShown] = useState(false);

  useEffect(() => {
    const update = () => setShown(showsScrollTop(window.scrollY));
    update();
    window.addEventListener("scroll", update, { passive: true });
    return () => window.removeEventListener("scroll", update);
  }, []);

  const toTop = () => {
    const reduce = window.matchMedia?.(
      "(prefers-reduced-motion: reduce)",
    ).matches;
    window.scrollTo({ top: 0, behavior: reduce ? "auto" : "smooth" });
  };

  return (
    <button
      type="button"
      className={styles.button}
      data-shown={shown || undefined}
      aria-label={t.scrollTop}
      title={t.scrollTop}
      tabIndex={shown ? 0 : -1}
      aria-hidden={!shown || undefined}
      onClick={toTop}
    >
      <ChevronUpIcon className={styles.icon} />
    </button>
  );
}
