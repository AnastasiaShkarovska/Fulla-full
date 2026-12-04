import { CheckIcon } from "../../shared/icons";
import { BASE_COLORS, COLOR_GROUPS, COLOR_SWATCHES } from "../../shared/colors";
import type { ColorKey } from "../../shared/colors";
import { catalogTexts as t, colorGroupLabels } from "../../shared/messages.uk";
import type { ColorOption } from "./catalog";
import styles from "./CatalogPage.module.css";

interface ColorFilterProps {
  id: string;
  /** Colours with cards (colorOptions, over the other filters); null while loading. */
  options: readonly ColorOption[] | null;
  /** Chosen colour keys (?color=). */
  selected: readonly ColorKey[];
  /** A click applies at once; a second click removes the colour (like sizes and brands). */
  onToggle: (key: ColorKey) => void;
  /** «Більше кольорів» open. The panel owns this state, so this component has no hooks. */
  expanded: boolean;
  onToggleExpanded: () => void;
}

/**
 * «Колір»: the base colours at once (a 22 px swatch, the name and the count), then «Більше
 * кольорів +» with the shades in small titled groups (Світлі, Сині…). Only colours with cards
 * under the other filters are shown. A chosen shade keeps the groups open, so a choice never
 * disappears. Each colour is a toggle (aria-pressed); a chosen one has a ✓ on its swatch and a
 * green underline.
 */
export function ColorFilter({
  id,
  options,
  selected,
  onToggle,
  expanded,
  onToggleExpanded,
}: ColorFilterProps) {
  if (options === null) {
    return <p className={styles.groupSoon}>{t.brandLoading}</p>;
  }
  if (options.length === 0) {
    return <p className={styles.groupSoon}>{t.colorEmpty}</p>;
  }
  const byKey = new Map(options.map((option) => [option.key, option]));
  const chosen = new Set(selected);
  const base = BASE_COLORS.flatMap((key) => byKey.get(key) ?? []);
  const groups = COLOR_GROUPS.map((group) => ({
    key: group.key,
    options: group.colors.flatMap((key) => byKey.get(key) ?? []),
  })).filter((group) => group.options.length > 0);
  const extraChosen = groups.some((group) =>
    group.options.some((option) => chosen.has(option.key)),
  );
  const showExtra = groups.length > 0 && (expanded || extraChosen);
  const extraId = `${id}-more`;

  const colorButton = (option: ColorOption) => (
    <li key={option.key}>
      <button
        type="button"
        className={styles.color}
        data-color={option.key}
        aria-pressed={chosen.has(option.key)}
        aria-label={t.colorLabel(option.label, option.count)}
        onClick={() => onToggle(option.key)}
      >
        <span
          className={styles.colorSwatch}
          data-color={option.key}
          style={{ background: COLOR_SWATCHES[option.key] }}
          aria-hidden="true"
        >
          <CheckIcon />
        </span>
        <span className={styles.colorName}>{option.label}</span>
        <span className={styles.colorCount}>{t.colorCount(option.count)}</span>
      </button>
    </li>
  );

  return (
    <fieldset className={styles.sizeFieldset}>
      <legend className={styles.visuallyHidden}>{t.colorGroup}</legend>
      {base.length > 0 && (
        <ul
          id={`${id}-list`}
          className={styles.colorList}
          aria-label={t.colorListLabel}
        >
          {base.map(colorButton)}
        </ul>
      )}
      {showExtra && (
        <div
          id={extraId}
          className={styles.sizeGroups}
          role="group"
          aria-label={t.colorMoreListLabel}
        >
          {groups.map((group) => (
            <div key={group.key} className={styles.sizeGroup}>
              <p
                id={`${extraId}-${group.key}`}
                className={styles.sizeGroupTitle}
              >
                {colorGroupLabels[group.key]}
              </p>
              <ul
                className={styles.colorList}
                aria-labelledby={`${extraId}-${group.key}`}
              >
                {group.options.map(colorButton)}
              </ul>
            </div>
          ))}
        </div>
      )}
      {/* One element in both states, so the focus stays on it after the click. */}
      {groups.length > 0 && !extraChosen && (
        <button
          type="button"
          className={styles.sizeMore}
          aria-expanded={showExtra}
          aria-controls={extraId}
          onClick={onToggleExpanded}
        >
          {showExtra ? t.colorCollapse : t.colorShowMore}
          <span aria-hidden="true">{showExtra ? " −" : " +"}</span>
        </button>
      )}
    </fieldset>
  );
}
