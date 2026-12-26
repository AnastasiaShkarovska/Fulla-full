import { CloseIcon } from "../../shared/icons";
import { eventsTexts as t } from "../../shared/messages";
import { filterSelection, type EventSelection } from "./eventRules";
import {
  countShades,
  familyOf,
  SHADE_FAMILIES,
  shadeSwatch,
} from "./eventShades";
import { toggleShade, type FilterChoice } from "./filterParams";
import styles from "./EventFilters.module.css";

/**
 * «Що шукаєш» (a dress, a suit, something for a man…) and «Кольорова гама»: the families of
 * shades, then the shades of the chosen one. Only what the event really has is offered: the
 * families and shades follow the chosen kind of clothes. A family starts with all its shades on; a click takes one away or puts
 * it back. Every choice applies at once.
 */
export function EventFilters({
  all,
  choice,
  onChoose,
}: {
  /** Everything of the event (in the chosen section), before the choice. */
  all: EventSelection;
  choice: FilterChoice;
  onChoose: (choice: Partial<FilterChoice>) => void;
}) {
  const { group, family, shades } = choice;
  const ofKind = filterSelection(all, { group, shades: null });
  const counts = countShades(ofKind.cards);
  // The chosen family stays, so a choice never disappears.
  const families = SHADE_FAMILIES.map((item) => ({
    key: item.key,
    shades: item.shades.filter((shade) => counts.has(shade)),
  })).filter((item) => item.shades.length > 0 || item.key === family);
  const open = families.find((item) => item.key === family);
  const own = familyOf(family)?.shades ?? [];

  return (
    <section className={styles.filters} aria-label={t.filtersLabel}>
      <div>
        <h2 id="event-what" className={styles.title}>
          {t.whatTitle}
        </h2>
        <ul className={styles.chips} aria-labelledby="event-what">
          {[null, ...all.groups.map((item) => item.key)].map((key) => (
            <li key={key ?? "all"}>
              <button
                type="button"
                className={styles.chip}
                aria-pressed={group === key}
                onClick={() => onChoose({ group: key })}
              >
                {key === null ? t.sections.all : t.groups[key]}
              </button>
            </li>
          ))}
        </ul>
      </div>

      <div>
        <h2 id="event-palette" className={styles.title}>
          {t.paletteTitle}
        </h2>
        <p className={styles.hint}>{t.paletteHint}</p>
        <ul className={styles.families} aria-labelledby="event-palette">
          {families.map((item) => (
            <li key={item.key}>
              <button
                type="button"
                className={styles.family}
                aria-pressed={item.key === family}
                onClick={() =>
                  onChoose({
                    family: item.key === family ? null : item.key,
                    shades: [],
                  })
                }
              >
                <span className={styles.bands} aria-hidden="true">
                  {(item.shades.length > 0 ? item.shades : own).map((shade) => (
                    <span
                      key={shade}
                      style={{ background: shadeSwatch(shade) }}
                    />
                  ))}
                </span>
                {t.families[item.key]}
              </button>
            </li>
          ))}
        </ul>
      </div>

      {open !== undefined && open.shades.length > 1 && (
        <ul className={styles.chips} aria-label={t.shadesLabel}>
          <li>
            <button
              type="button"
              className={styles.chip}
              aria-pressed={shades.length === 0}
              onClick={() => onChoose({ shades: [] })}
            >
              {t.allShades}
            </button>
          </li>
          {open.shades.map((shade) => {
            const chosen = shades.length === 0 || shades.includes(shade);
            return (
              <li key={shade}>
                <button
                  type="button"
                  className={`${styles.chip} ${styles.shade}`}
                  aria-pressed={chosen}
                  title={chosen ? t.removeShade : t.addShade}
                  onClick={() =>
                    onChoose(toggleShade(shade, open.shades, shades))
                  }
                >
                  <span
                    className={styles.dot}
                    style={{ background: shadeSwatch(shade) }}
                    aria-hidden="true"
                  />
                  {t.shades[shade]}
                  <span className={styles.count}>{counts.get(shade)}</span>
                  <CloseIcon className={styles.mark} />
                </button>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
