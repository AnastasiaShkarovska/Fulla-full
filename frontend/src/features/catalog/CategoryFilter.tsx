import type { ProductCategory } from "../../api/types";
import { catalogTexts as t } from "../../shared/messages.uk";
import type { CategoryOption } from "./catalog";
import styles from "./CatalogPage.module.css";

interface CategoryFilterProps {
  id: string;
  /** Categories with products, in the order of the fixed list; null while loading. */
  options: readonly CategoryOption[] | null;
  /** Chosen category keys. */
  selected: readonly ProductCategory[];
  /** A click applies at once and a second click removes the category (like sizes and brands). */
  onToggle: (key: ProductCategory) => void;
}

/**
 * «Категорія одягу» (ADR-0019): a fieldset (legend «Категорія одягу») with one pill per
 * category that has products, «Сукні (12)», several at once (OR between them). Each pill is a
 * toggle: aria-pressed tells whether it is chosen.
 */
export function CategoryFilter({
  id,
  options,
  selected,
  onToggle,
}: CategoryFilterProps) {
  if (options === null) {
    return <p className={styles.groupSoon}>{t.brandLoading}</p>;
  }
  if (options.length === 0) {
    return <p className={styles.groupSoon}>{t.categoryEmpty}</p>;
  }
  const chosen = new Set(selected);
  return (
    <fieldset className={styles.sizeFieldset}>
      <legend className={styles.visuallyHidden}>{t.categoryGroup}</legend>
      <ul
        id={`${id}-list`}
        className={styles.sizeList}
        aria-label={t.categoryListLabel}
      >
        {options.map((option) => (
          <li key={option.key}>
            <button
              type="button"
              className={`${styles.size} ${styles.category}`}
              aria-pressed={chosen.has(option.key)}
              aria-label={t.categoryLabel(option.label, option.count)}
              onClick={() => onToggle(option.key)}
            >
              {option.label}{" "}
              <span className={styles.categoryCount}>
                {t.categoryCount(option.count)}
              </span>
            </button>
          </li>
        ))}
      </ul>
    </fieldset>
  );
}
