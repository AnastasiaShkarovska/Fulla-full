import { catalogTexts as t } from "../../shared/messages";
import { groupExtraSizes } from "../../shared/sizes";
import type { SizeOption } from "./catalog";
import styles from "./CatalogPage.module.css";

/** Always visible, smallest first; every other size waits under «Інші розміри». */
export const BASE_SIZES: readonly string[] = ["XS", "S", "M", "L", "XL", "XXL"];

interface SizeFilterProps {
  id: string;
  /** Sizes in stock, in size order; null while the catalogue is loading. */
  options: readonly SizeOption[] | null;
  /** Chosen size keys (sizeKey). */
  selected: readonly string[];
  /** A click applies at once and a second click removes the size (like the brands). */
  onToggle: (key: string) => void;
  /** «Інші розміри» open. The panel owns this state, so this component has no hooks. */
  expanded: boolean;
  onToggleExpanded: () => void;
}

/** XS…XXL in that order, then everything else (grouped when shown, see groupExtraSizes). */
export function splitSizes(options: readonly SizeOption[]): {
  base: SizeOption[];
  extra: SizeOption[];
} {
  const base = BASE_SIZES.flatMap((key) =>
    options.filter((option) => option.key === key),
  );
  const extra = options.filter((option) => !BASE_SIZES.includes(option.key));
  return { base, extra };
}

/**
 * «Розмір»: a fieldset (legend «Розмір») with one round button per size in stock. XS, S, M, L,
 * XL, XXL are always there; the rest (XXS, 3XL…, composites such as «XS/S», «One size», numbers)
 * sit in a second, smaller list behind «Інші розміри (N)». A chosen size from that list keeps it
 * open (and the button away), so a chosen size never disappears. Each size is a toggle:
 * aria-pressed tells whether it is chosen, the accessible name says how many products have it.
 */
export function SizeFilter({
  id,
  options,
  selected,
  onToggle,
  expanded,
  onToggleExpanded,
}: SizeFilterProps) {
  if (options === null) {
    return <p className={styles.groupSoon}>{t.brandLoading}</p>;
  }
  if (options.length === 0) {
    return <p className={styles.groupSoon}>{t.sizeEmpty}</p>;
  }
  const chosen = new Set(selected);
  const { base, extra } = splitSizes(options);
  const extraChosen = extra.some((option) => chosen.has(option.key));
  const showExtra = extra.length > 0 && (expanded || extraChosen);
  const extraId = `${id}-more`;

  // Out of stock (a size kept in the URL that has no cards now): grey and crossed out, not
  // clickable — unless it is chosen, so it can still be taken off.
  const sizeButton = (option: SizeOption, className: string | undefined) => (
    <li key={option.key}>
      <button
        type="button"
        className={className}
        disabled={option.count === 0 && !chosen.has(option.key)}
        data-out={option.count === 0 ? "" : undefined}
        aria-pressed={chosen.has(option.key)}
        aria-label={t.sizeLabel(option.label, option.count)}
        title={t.sizeLabel(option.label, option.count)}
        onClick={() => onToggle(option.key)}
      >
        {option.label}
      </button>
    </li>
  );

  return (
    // A group of toggles: the legend names it for screen readers (the visible title is the
    // group heading above).
    <fieldset className={styles.sizeFieldset}>
      <legend className={styles.visuallyHidden}>{t.sizeGroup}</legend>
      {base.length > 0 && (
        <ul
          id={`${id}-list`}
          className={styles.sizeList}
          aria-label={t.sizeListLabel}
        >
          {base.map((option) => sizeButton(option, styles.size))}
        </ul>
      )}
      {showExtra && (
        // In groups (Розширені, Проміжні, EU, …), each with a small title that names its list.
        <div
          id={extraId}
          className={styles.sizeGroups}
          role="group"
          aria-label={t.sizeMoreListLabel}
        >
          {groupExtraSizes(extra).map(({ group, options: list }) => (
            <div key={group} className={styles.sizeGroup}>
              <p id={`${extraId}-${group}`} className={styles.sizeGroupTitle}>
                {t.sizeGroups[group]}
              </p>
              <ul
                className={`${styles.sizeList} ${styles.sizeGroupList}`}
                aria-labelledby={`${extraId}-${group}`}
              >
                {list.map((option) =>
                  sizeButton(option, `${styles.size} ${styles.sizeSmall}`),
                )}
              </ul>
            </div>
          ))}
        </div>
      )}
      {/* One element in both states, so the focus stays on it after the click. */}
      {extra.length > 0 && !extraChosen && (
        <button
          type="button"
          className={styles.sizeMore}
          aria-expanded={showExtra}
          aria-controls={extraId}
          onClick={onToggleExpanded}
        >
          {showExtra ? t.sizeCollapse : t.sizeShowMore(extra.length)}
          <span aria-hidden="true">{showExtra ? "▴" : "▾"}</span>
        </button>
      )}
    </fieldset>
  );
}
