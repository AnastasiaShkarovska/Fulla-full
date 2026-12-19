import { useState, type ReactNode } from "react";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import { ChevronDownIcon } from "../../shared/icons";
import styles from "./CatalogPage.module.css";

interface FilterGroupProps {
  /** Prefix of the element IDs of the group. */
  id: string;
  title: string;
  /** The section's icon on the left of the heading row (golden brown, 18px). */
  icon: ReactNode;
  /**
   * What is chosen, on the right of the heading row («M, L», «800–3 500 грн», a colour dot
   * and its name). null: nothing chosen — `empty` in grey.
   */
  summary: ReactNode;
  /** «Будь-який» / «Будь-яка» / «Усі» while nothing is chosen. */
  empty: string;
  /**
   * How many values are chosen in the section: «Розмір · 2» in the heading, so a collapsed
   * section still shows that it holds a choice. 0 or omitted: the title alone.
   */
  count?: number;
  children: ReactNode;
}

/**
 * A section of the filter panel: a white card; the whole heading row opens and closes it.
 * Every section starts collapsed, a section with a choice too: the panel unmounts on close,
 * so its open sections are never kept between two openings (nothing is stored either).
 */
export function FilterGroup(props: FilterGroupProps) {
  const [open, setOpen] = useState(false);
  const reduceMotion = useReducedMotion() ?? false;
  return (
    <FilterGroupView
      {...props}
      open={open}
      onToggle={() => setOpen((value) => !value)}
      reduceMotion={reduceMotion}
    />
  );
}

interface FilterGroupViewProps extends FilterGroupProps {
  open: boolean;
  onToggle: () => void;
  reduceMotion: boolean;
}

/**
 * Hook-free markup of a section (rendered by tests without a DOM): a card (a gold border while
 * something is chosen, data-active) with the heading row — icon, title, the summary of the
 * choice and a chevron that turns — and the body under it, which opens smoothly.
 */
export function FilterGroupView({
  id,
  title,
  icon,
  summary,
  empty,
  count = 0,
  children,
  open,
  onToggle,
  reduceMotion,
}: FilterGroupViewProps) {
  const buttonId = `${id}-button`;
  const bodyId = `${id}-body`;
  const chosen = summary !== null;
  return (
    <section
      className={styles.group}
      data-active={chosen ? "" : undefined}
      data-open={open ? "" : undefined}
    >
      <h3 className={styles.groupHeading}>
        <button
          id={buttonId}
          type="button"
          className={styles.groupToggle}
          aria-expanded={open}
          aria-controls={bodyId}
          onClick={onToggle}
        >
          <span className={styles.groupIcon} aria-hidden="true">
            {icon}
          </span>
          <span className={styles.groupTitle}>
            {title}
            {count > 0 && (
              <span className={styles.groupCount}>{` · ${count}`}</span>
            )}
          </span>
          <span
            className={styles.groupCurrent}
            data-empty={chosen ? undefined : ""}
          >
            <span className={styles.groupCurrentText}>
              {chosen ? summary : empty}
            </span>
          </span>
          <ChevronDownIcon className={styles.groupChevron} />
        </button>
      </h3>
      <AnimatePresence initial={false}>
        {open && (
          <motion.div
            key="body"
            id={bodyId}
            role="region"
            aria-labelledby={buttonId}
            className={styles.groupBody}
            // Clipped only while the height animates, so focus rings and the slider thumbs
            // are never cut off once the section is open.
            initial={{ height: 0, opacity: 0, overflow: "hidden" }}
            animate={{
              height: "auto",
              opacity: 1,
              transitionEnd: { overflow: "visible" },
            }}
            exit={{ height: 0, opacity: 0, overflow: "hidden" }}
            transition={{ duration: reduceMotion ? 0 : 0.2, ease: "easeOut" }}
          >
            <div className={styles.groupBodyInner}>{children}</div>
          </motion.div>
        )}
      </AnimatePresence>
    </section>
  );
}
