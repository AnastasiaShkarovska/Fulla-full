import type { ProductCategory } from "../../api/types";
import { categoryLabels, genderTexts } from "../../shared/messages.uk";
import styles from "./SectionCategories.module.css";

interface Props {
  /** The categories with cards in the section shown, in the fixed order. */
  categories: readonly ProductCategory[];
  selected: readonly ProductCategory[];
  onToggle: (category: ProductCategory) => void;
}

/**
 * Under «ЖІНОЧЕ» / «ЧОЛОВІЧЕ»: the categories of that section (or of all cards) as pills; a
 * pill toggles ?category= like the header menu. Without hooks, for the tests.
 */
export function SectionCategories({ categories, selected, onToggle }: Props) {
  if (categories.length === 0) return null;
  return (
    <ul className={styles.list} aria-label={genderTexts.categories}>
      {categories.map((key) => (
        <li key={key}>
          <button
            type="button"
            className={styles.pill}
            aria-pressed={selected.includes(key)}
            data-category={key}
            onClick={() => onToggle(key)}
          >
            {categoryLabels[key]}
          </button>
        </li>
      ))}
    </ul>
  );
}
