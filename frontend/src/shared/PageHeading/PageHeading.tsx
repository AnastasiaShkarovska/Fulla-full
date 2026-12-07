import { useLayoutEffect, useRef, useState } from "react";
import { Link } from "react-router";
import { ChevronLeftIcon } from "../icons";
import css from "./PageHeading.module.css";

/**
 * The row above a page's content, the same on /cart and /checkout: «← Назад» on the left, the
 * h1 in the middle of the page. One row only when the title fits in the middle with room for the
 * link on BOTH sides (so it stays centred); else the link goes above the title, which is never
 * cut and never runs into the link. Measured on every resize and once the fonts are in.
 */
export function PageHeading({
  backTo,
  backState,
  backLabel,
  title,
  titleId,
  focusableTitle = false,
}: {
  backTo: string;
  /** Router state for the link (e.g. scroll to «Усі товари»). */
  backState?: unknown;
  backLabel: string;
  title: string;
  titleId: string;
  /** tabIndex -1: the page may move the focus to the title. */
  focusableTitle?: boolean;
}) {
  const rootRef = useRef<HTMLDivElement | null>(null);
  const linkRef = useRef<HTMLAnchorElement | null>(null);
  const titleRef = useRef<HTMLHeadingElement | null>(null);
  // null until measured (server render, tests): stacked.
  const [stacked, setStacked] = useState<boolean | null>(null);

  useLayoutEffect(() => {
    const root = rootRef.current;
    const link = linkRef.current;
    const heading = titleRef.current;
    if (root === null || link === null || heading === null) return;
    const measure = () => {
      root.dataset.measuring = "";
      const titleWidth = heading.getBoundingClientRect().width;
      delete root.dataset.measuring;
      setStacked(!rowFits(root.clientWidth, link.offsetWidth, titleWidth));
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(root);
    void document.fonts?.ready.then(measure);
    return () => observer.disconnect();
  }, [title, backLabel]);

  return (
    <div
      ref={rootRef}
      className={css.head}
      data-stacked={stacked === null ? undefined : stacked}
    >
      <Link ref={linkRef} to={backTo} state={backState} className={css.back}>
        <ChevronLeftIcon className={css.backIcon} />
        <span>{backLabel}</span>
      </Link>
      <h1
        ref={titleRef}
        id={titleId}
        className={css.title}
        tabIndex={focusableTitle ? -1 : undefined}
      >
        {title}
      </h1>
    </div>
  );
}

/** The column gap of the row (--space-2). */
export const ROW_GAP_PX = 16;

/**
 * Does «link | title | (same room)» fit in `width`? The title is centred, so the link's room is
 * needed on both sides.
 */
export function rowFits(
  width: number,
  linkWidth: number,
  titleWidth: number,
): boolean {
  return titleWidth + 2 * (linkWidth + ROW_GAP_PX) <= width;
}
