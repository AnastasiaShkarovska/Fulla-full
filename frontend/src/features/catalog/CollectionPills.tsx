import { useEffect, useRef, useState, type Ref } from "react";
import { catalogTexts as t } from "../../shared/messages.uk";
import type { CollectionOption } from "./catalog";
import styles from "./CollectionPills.module.css";

const TITLE_ID = "collections-title";
const LIST_ID = "collections-list";

/** Rows of pills shown before «Усі колекції (N)». */
export const COLLECTION_ROWS = 2;

/**
 * The first pill that does not fit into `rows` rows, from the pills' offsetTop (in order;
 * a wrapped row starts lower). null when every pill fits: then there is no «Усі колекції».
 */
export function firstHiddenPill(
  tops: readonly number[],
  rows: number = COLLECTION_ROWS,
): number | null {
  let row = 0;
  let rowTop: number | null = null;
  for (let index = 0; index < tops.length; index += 1) {
    const top = tops[index]!;
    if (rowTop === null || top > rowTop) {
      rowTop = top;
      row += 1;
      if (row > rows) return index;
    }
  }
  return null;
}

interface CollectionPillsProps {
  /** The brand's collections (collectionOptions); the block is not shown when there are none. */
  collections: readonly CollectionOption[];
  /** Cards of the whole brand: «Усі · N». */
  total: number;
  /** The chosen collection key, or undefined for «Усі». */
  selected: string | undefined;
  /** A pill: a collection key, or null for «Усі». */
  onSelect: (key: string | null) => void;
}

/**
 * ADR-0020: «Колекції» under the header of a brand page with collections («Всі. Свої»). Text
 * pills «Назва · N» («Усі · N» first, then by name) in rows; two rows at first, then
 * «Усі колекції (N)» / «Згорнути» like «Усі бренди (N)» on the home page. The rows are measured
 * in the browser (pill widths depend on the text). Brands without collections get nothing.
 */
export function CollectionPills(props: CollectionPillsProps) {
  const listRef = useRef<HTMLUListElement>(null);
  const [expanded, setExpanded] = useState(false);
  const [hiddenFrom, setHiddenFrom] = useState<number | null>(null);

  useEffect(() => {
    const list = listRef.current;
    if (list === null) return;
    const measure = () => {
      const tops = [...list.children].map(
        (item) => (item as HTMLElement).offsetTop,
      );
      setHiddenFrom(firstHiddenPill(tops));
    };
    measure();
    if (typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(measure);
    observer.observe(list);
    return () => observer.disconnect();
  }, [props.collections]);

  return (
    <CollectionPillsView
      {...props}
      listRef={listRef}
      hiddenFrom={hiddenFrom}
      expanded={expanded}
      onToggle={() => setExpanded((open) => !open)}
    />
  );
}

interface CollectionPillsViewProps extends CollectionPillsProps {
  listRef?: Ref<HTMLUListElement>;
  /** Index of the first pill below the second row (firstHiddenPill); null = all fit. */
  hiddenFrom: number | null;
  expanded: boolean;
  onToggle: () => void;
}

/** Hook-free markup: heading, the pills, «Усі колекції (N)» / «Згорнути». */
export function CollectionPillsView({
  collections,
  total,
  selected,
  onSelect,
  listRef,
  hiddenFrom,
  expanded,
  onToggle,
}: CollectionPillsViewProps) {
  if (collections.length === 0) return null;
  const pills = [
    { key: null, label: t.collectionAll, count: total },
    ...collections,
  ];
  const canExpand = hiddenFrom !== null;
  const collapsed = canExpand && !expanded;

  return (
    <section className={styles.section} aria-labelledby={TITLE_ID}>
      <h2 id={TITLE_ID} className={styles.title}>
        {t.collectionsLabel}
      </h2>
      <ul
        ref={listRef}
        id={LIST_ID}
        className={styles.list}
        data-collapsed={collapsed}
      >
        {pills.map((pill, index) => {
          // Below the second row while collapsed: clipped, so out of the tab order too.
          const hidden = collapsed && index >= (hiddenFrom ?? Infinity);
          return (
            <li
              key={pill.key ?? ""}
              inert={hidden || undefined}
              aria-hidden={hidden || undefined}
            >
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
          );
        })}
      </ul>
      {canExpand && (
        <div className={styles.more}>
          <button
            type="button"
            className={styles.moreButton}
            aria-expanded={expanded}
            aria-controls={LIST_ID}
            onClick={onToggle}
          >
            {expanded
              ? t.collectionsCollapse
              : t.collectionsAll(collections.length)}
          </button>
        </div>
      )}
    </section>
  );
}
