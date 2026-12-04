import type { Section } from "../genders";
import { genderTexts as t } from "../messages.uk";
import styles from "./GenderTabs.module.css";

interface Props {
  /** The section shown; null = all cards (neither tab is active). */
  section: Section | null;
  /** A tab click; a click on the active tab gives null (all cards again). */
  onSelect: (section: Section | null) => void;
}

/**
 * «ЖІНОЧЕ» / «ЧОЛОВІЧЕ» above the categories of the header's «Категорії» menu (the only place
 * a section is chosen besides the feed's step): two big tabs in the wide heading font, the
 * active one underlined in green. Buttons with aria-pressed (each one toggles its section);
 * without hooks, for the tests.
 */
export function GenderTabs({ section, onSelect }: Props) {
  return (
    <div className={styles.box}>
      <div className={styles.tabs} role="group" aria-label={t.tabs}>
        {(["women", "men"] as const).map((key) => (
          <button
            key={key}
            type="button"
            className={styles.tab}
            aria-pressed={section === key}
            data-section={key}
            onClick={() => onSelect(section === key ? null : key)}
          >
            {t[key]}
          </button>
        ))}
      </div>
    </div>
  );
}
