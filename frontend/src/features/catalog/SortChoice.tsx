import { SORTS, type ProductSort } from "../../shared/productSort";
import { sortTexts as t } from "../../shared/messages.uk";
import styles from "./CatalogPage.module.css";

interface SortChoiceProps {
  /** Prefix of the element IDs (the radio group's name). */
  id: string;
  value: ProductSort;
  onChange: (sort: ProductSort) => void;
}

/**
 * «Сортування» under the price slider of the filter panel: four pills, one chosen (native
 * radio buttons, so the arrow keys move between them). Applied at once — the same ?sort= as the
 * search's «Сортування» list, so both always show the same choice.
 */
export function SortChoice({ id, value, onChange }: SortChoiceProps) {
  const name = `${id}-sort`;
  return (
    <fieldset className={styles.sortFieldset}>
      <legend className={styles.sortLegend}>{t.label}</legend>
      <div className={styles.sortOptions}>
        {SORTS.map((sort) => (
          <label key={sort} className={styles.sortOption}>
            <input
              type="radio"
              name={name}
              value={sort}
              checked={value === sort}
              onChange={() => onChange(sort)}
              className={styles.sortRadio}
            />
            <span className={styles.sortPill}>{t.options[sort]}</span>
          </label>
        ))}
      </div>
    </fieldset>
  );
}
