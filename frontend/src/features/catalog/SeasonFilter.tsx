import { CheckIcon } from "../../shared/icons";
import { catalogMenuTexts, catalogTexts as t } from "../../shared/messages";
import type { SeasonOption } from "../../shared/seasons";
import type { Season } from "../feed/feedRules";
import styles from "./CatalogPage.module.css";

interface SeasonFilterProps {
  id: string;
  /** The four seasons with their cards under the other filters; null while loading. */
  options: readonly SeasonOption[] | null;
  /** Chosen seasons (?season=). None: every card is shown. */
  selected: readonly Season[];
  /** The season of today's date: «· зараз» after it. */
  current: Season;
  /** A click applies at once; a second click removes the season. */
  onToggle: (key: Season) => void;
}

/**
 * «Сезон»: a checkbox per season (Зима, Весна, Літо, Осінь) with its count, «· зараз» after the
 * current one. Nothing chosen by default. A card that fits no season counts in all four.
 */
export function SeasonFilter({
  id,
  options,
  selected,
  current,
  onToggle,
}: SeasonFilterProps) {
  if (options === null) {
    return <p className={styles.groupSoon}>{t.brandLoading}</p>;
  }
  const chosen = new Set(selected);
  return (
    <fieldset className={styles.sizeFieldset}>
      <legend className={styles.visuallyHidden}>{t.seasonGroup}</legend>
      <div className={styles.brandOptions} data-seasons="">
        {options.map((option) => {
          const inputId = `${id}-${option.key.toLowerCase()}`;
          const name = catalogMenuTexts.seasonNames[option.key];
          return (
            <label
              key={option.key}
              htmlFor={inputId}
              className={styles.brandOption}
              data-season={option.key}
            >
              <input
                id={inputId}
                type="checkbox"
                className={styles.checkboxInput}
                checked={chosen.has(option.key)}
                aria-label={t.seasonOptionLabel(name, option.count)}
                onChange={() => onToggle(option.key)}
              />
              <span className={styles.checkboxBox} aria-hidden="true">
                <CheckIcon />
              </span>
              <span className={styles.brandName}>
                {name}
                {option.key === current && (
                  <span className={styles.seasonNow} data-season-now="">
                    {" "}
                    {t.seasonNowMark}
                  </span>
                )}
              </span>
              <span className={styles.brandCount} aria-hidden="true">
                {t.seasonCount(option.count)}
              </span>
            </label>
          );
        })}
      </div>
    </fieldset>
  );
}
