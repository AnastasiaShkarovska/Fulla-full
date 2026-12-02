import type { SearchFacets } from "../../api/types";
import { searchTexts as t } from "../../shared/messages.uk";
import catalogStyles from "../catalog/CatalogPage.module.css";
import styles from "./SearchPage.module.css";

/**
 * «Колір» of the search page (ADR-0025): one toggle pill per colour of the matches, with a
 * swatch when the colour is known, several at once (OR), like sizes and categories.
 */
export function ColorFilter({
  options,
  selected,
  onToggle,
}: {
  options: SearchFacets["colors"] | null;
  selected: readonly string[];
  onToggle: (name: string) => void;
}) {
  if (options === null) return null;
  const chosen = new Set(selected.map((c) => c.toLocaleLowerCase("uk")));
  return (
    <fieldset className={catalogStyles.sizeFieldset}>
      <legend className={catalogStyles.visuallyHidden}>{t.colors}</legend>
      <ul className={catalogStyles.sizeList}>
        {options.map((option) => (
          <li key={option.name}>
            <button
              type="button"
              className={`${catalogStyles.size} ${catalogStyles.category}`}
              aria-pressed={chosen.has(option.name.toLocaleLowerCase("uk"))}
              aria-label={t.colorLabel(option.name, option.count)}
              onClick={() => onToggle(option.name)}
            >
              {option.hex !== null && (
                <span
                  className={styles.swatch}
                  style={{ backgroundColor: option.hex }}
                  aria-hidden="true"
                />
              )}
              {option.name}{" "}
              <span className={catalogStyles.categoryCount}>
                ({option.count})
              </span>
            </button>
          </li>
        ))}
      </ul>
    </fieldset>
  );
}
