import { useState } from "react";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import { ChevronDownIcon, CloseIcon } from "../../shared/icons";
import { catalogTexts as t } from "../../shared/messages.uk";
import type { CollectionOption } from "./catalog";
import styles from "./CollectionPills.module.css";

const TITLE_ID = "collections-title";
const LIST_ID = "collections-list";

interface CollectionPillsProps {
  /** The brand's collections (collectionOptions); the block is not shown when there are none. */
  collections: readonly CollectionOption[];
  /** Cards of the whole brand: «Усі · N». */
  total: number;
  /** The chosen collection key, or undefined for «Усі». */
  selected: string | undefined;
  /** A pill: a collection key, or null for «Усі» (also the ✕ of the chosen pill). */
  onSelect: (key: string | null) => void;
}

/**
 * ADR-0020: «Колекції» under the header of a brand page with collections («Всі. Свої»). Collapsed
 * at first: only «Колекції (N)» (and the chosen collection as a filled pill with ✕). The button
 * opens the text pills «Назва · N» («Усі · N» first, then by name) and closes them again. The
 * open state lives only here: not in the URL, not remembered (CatalogPage remounts it per brand).
 * Brands without collections get nothing.
 */
export function CollectionPills(props: CollectionPillsProps) {
  const [expanded, setExpanded] = useState(false);
  const reduceMotion = useReducedMotion() ?? false;
  return (
    <CollectionPillsView
      {...props}
      expanded={expanded}
      onToggle={() => setExpanded((open) => !open)}
      reduceMotion={reduceMotion}
    />
  );
}

interface CollectionPillsViewProps extends CollectionPillsProps {
  expanded: boolean;
  onToggle: () => void;
  reduceMotion?: boolean;
}

/** Hook-free markup: the toggle, the chosen pill while collapsed, the pills while open. */
export function CollectionPillsView({
  collections,
  total,
  selected,
  onSelect,
  expanded,
  onToggle,
  reduceMotion = false,
}: CollectionPillsViewProps) {
  if (collections.length === 0) return null;
  const pills = [
    { key: null, label: t.collectionAll, count: total },
    ...collections,
  ];
  const chosen =
    selected === undefined
      ? undefined
      : collections.find((option) => option.key === selected);

  return (
    <section className={styles.section} aria-labelledby={TITLE_ID}>
      <h2 id={TITLE_ID} className={styles.visuallyHidden}>
        {t.collectionsLabel}
      </h2>
      <div className={styles.bar}>
        <button
          type="button"
          className={styles.toggle}
          aria-expanded={expanded}
          aria-controls={LIST_ID}
          onClick={onToggle}
        >
          {expanded ? t.collectionsHide : t.collectionsShow(collections.length)}
          <ChevronDownIcon
            className={styles.chevron}
            data-open={expanded}
            aria-hidden="true"
          />
        </button>
        {!expanded && chosen !== undefined && (
          <button
            type="button"
            className={`${styles.pill} ${styles.chosen}`}
            aria-label={t.collectionChipLabel(chosen.label)}
            onClick={() => onSelect(null)}
          >
            <span className={styles.pillText}>
              {t.collectionPill(chosen.label, chosen.count)}
            </span>
            <CloseIcon aria-hidden="true" />
          </button>
        )}
      </div>
      <div id={LIST_ID}>
        <AnimatePresence initial={false}>
          {expanded && (
            <motion.div
              key="pills"
              className={styles.listBox}
              initial={{ height: 0 }}
              animate={{ height: "auto" }}
              exit={{ height: 0 }}
              transition={{ duration: reduceMotion ? 0 : 0.3, ease: "easeOut" }}
            >
              <ul className={styles.list}>
                {pills.map((pill) => (
                  <li key={pill.key ?? ""}>
                    <button
                      type="button"
                      className={styles.pill}
                      aria-pressed={
                        pill.key === null
                          ? selected === undefined
                          : selected === pill.key
                      }
                      onClick={() => onSelect(pill.key)}
                    >
                      {t.collectionPill(pill.label, pill.count)}
                    </button>
                  </li>
                ))}
              </ul>
            </motion.div>
          )}
        </AnimatePresence>
      </div>
    </section>
  );
}
