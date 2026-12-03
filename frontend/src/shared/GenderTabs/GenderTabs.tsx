import type { Section } from "../genders";
import { genderTexts as t } from "../messages.uk";
import styles from "./GenderTabs.module.css";

interface Props {
  /** The section shown; null = all cards (neither tab is active). */
  section: Section | null;
  /** A tab click; a click on the active tab gives null (all cards again). */
  onSelect: (section: Section | null) => void;
  /** Under the tabs: «Показуємо все. Оберіть розділ…» (no section has ever been chosen). */
  offer?: boolean;
  /** Smaller tabs for the header's category menu. */
  compact?: boolean;
}

/**
 * «ЖІНОЧЕ» / «ЧОЛОВІЧЕ» above the categories: two big tabs in the wide heading font, the
 * active one underlined in green. Buttons with aria-pressed (each one toggles its section);
 * without hooks, for the tests.
 */
export function GenderTabs({
  section,
  onSelect,
  offer = false,
  compact = false,
}: Props) {
  return (
    <div className={compact ? `${styles.box} ${styles.compact}` : styles.box}>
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
      {offer && section === null && <p className={styles.offer}>{t.offer}</p>}
    </div>
  );
}
