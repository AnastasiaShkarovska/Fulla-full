import { CloseIcon } from "../../shared/icons";
import { catalogTexts as t } from "../../shared/messages";
import type { FilterChip } from "./catalog";
import styles from "./CatalogPage.module.css";

interface AppliedFiltersProps {
  /** Prefix of the element IDs (the block's heading). */
  id: string;
  chips: readonly FilterChip[];
  /** ✕ of a chip: removes only that filter, at once. */
  onRemove: (chipId: string) => void;
}

/**
 * «Застосовані фільтри» at the top of the filter panel: one chip per active filter — «×» on
 * the left, the value on the right («× 3XL», «× 0 – 999 грн», «× Сукні») — in rows that wrap.
 * Nothing without active filters. «Скинути» for all of them is at the panel's bottom.
 */
export function AppliedFilters({ id, chips, onRemove }: AppliedFiltersProps) {
  if (chips.length === 0) return null;
  const titleId = `${id}-applied`;
  return (
    <section className={styles.applied} aria-labelledby={titleId}>
      <h3 id={titleId} className={styles.appliedTitle}>
        {t.appliedFilters}
      </h3>
      <ul className={styles.appliedList}>
        {chips.map((chip) => (
          <li key={chip.id}>
            <button
              type="button"
              className={styles.appliedChip}
              aria-label={chip.removeLabel}
              onClick={() => onRemove(chip.id)}
            >
              <CloseIcon className={styles.appliedIcon} />
              <span>{chip.short ?? chip.label}</span>
            </button>
          </li>
        ))}
      </ul>
    </section>
  );
}
