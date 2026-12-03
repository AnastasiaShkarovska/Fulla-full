import { useState } from "react";
import type { ProductCategory } from "../../api/types";
import type { Section, SectionChoice } from "../../shared/genders";
import { categoryLabels, genderTexts as t } from "../../shared/messages.uk";
import { toggled } from "./sectionChoice";
import styles from "./SectionStep.module.css";

interface Props {
  /** The section's categories with cards: the step's second screen. */
  categoriesOf: (section: Section | null) => readonly ProductCategory[];
  /** The section already chosen (the offer above the card): the step opens on its categories. */
  startAt?: SectionChoice | null;
  /** Preselected (the page's current section and categories). */
  initialChoice?: SectionChoice | null;
  initialCategories?: readonly ProductCategory[];
  onStart: (
    choice: SectionChoice,
    categories: readonly ProductCategory[],
  ) => void;
}

/**
 * «Що показати?» → «Жіноче» / «Чоловіче» / «Все», then «Які категорії?» with the categories of
 * that section as pills (several or none = all) and «Почати свайпати».
 */
export function SectionStep({
  categoriesOf,
  startAt = null,
  initialChoice = null,
  initialCategories = [],
  onStart,
}: Props) {
  const [choice, setChoice] = useState<SectionChoice | null>(startAt);
  const [selected, setSelected] = useState<readonly ProductCategory[]>(() =>
    startAt === null || startAt === initialChoice ? initialCategories : [],
  );
  return (
    <SectionStepView
      choice={choice}
      highlighted={choice ?? initialChoice}
      categories={
        choice === null ? [] : categoriesOf(choice === "all" ? null : choice)
      }
      selected={selected}
      onChoose={(next) => {
        // Another section: its own categories, nothing chosen yet.
        if (next !== initialChoice) setSelected([]);
        setChoice(next);
      }}
      onToggle={(key) =>
        setSelected((current) =>
          toggled(current, key, categoriesOf(choice === "all" ? null : choice)),
        )
      }
      onBack={() => setChoice(null)}
      onStart={() => {
        if (choice !== null) onStart(choice, selected);
      }}
    />
  );
}

/**
 * «Що показати? Жіноче · Чоловіче · Все» above the card for a buyer who has never chosen. The
 * card under it works as always; a choice opens the categories of that section.
 */
export function SectionOffer({
  onChoose,
}: {
  onChoose: (choice: SectionChoice) => void;
}) {
  return (
    <div
      className={styles.offer}
      role="group"
      aria-labelledby="section-offer-title"
    >
      <p id="section-offer-title" className={styles.offerTitle}>
        {t.stepTitle}
      </p>
      {(["women", "men", "all"] as const).map((key) => (
        <button
          key={key}
          type="button"
          className={styles.offerChoice}
          data-choice={key}
          onClick={() => onChoose(key)}
        >
          {t[key]}
        </button>
      ))}
    </div>
  );
}

interface ViewProps {
  /** null = the first screen. */
  choice: SectionChoice | null;
  /** The button marked on the first screen (the current section). */
  highlighted?: SectionChoice | null;
  categories: readonly ProductCategory[];
  selected: readonly ProductCategory[];
  onChoose: (choice: SectionChoice) => void;
  onToggle: (key: ProductCategory) => void;
  onBack: () => void;
  onStart: () => void;
}

/** Hook-free markup of the step, for the tests. */
export function SectionStepView({
  choice,
  highlighted = null,
  categories,
  selected,
  onChoose,
  onToggle,
  onBack,
  onStart,
}: ViewProps) {
  if (choice === null) {
    return (
      <div
        className={styles.step}
        role="group"
        aria-labelledby="section-step-title"
      >
        <h2 id="section-step-title" className={styles.title}>
          {t.stepTitle}
        </h2>
        <div className={styles.choices}>
          {(["women", "men", "all"] as const).map((key) => (
            <button
              key={key}
              type="button"
              className={styles.choice}
              data-choice={key}
              aria-pressed={highlighted === key}
              onClick={() => onChoose(key)}
            >
              {t[key]}
            </button>
          ))}
        </div>
      </div>
    );
  }
  return (
    <div
      className={styles.step}
      role="group"
      aria-labelledby="section-step-title"
    >
      <p className={styles.chosen}>{t[choice]}</p>
      <h2 id="section-step-title" className={styles.title}>
        {t.stepCategoriesTitle}
      </h2>
      <p className={styles.hint}>{t.stepCategoriesHint}</p>
      <ul className={styles.categories} aria-label={t.categories}>
        {categories.map((key) => (
          <li key={key}>
            <button
              type="button"
              className={styles.pill}
              data-category={key}
              aria-pressed={selected.includes(key)}
              onClick={() => onToggle(key)}
            >
              {categoryLabels[key]}
            </button>
          </li>
        ))}
      </ul>
      <div className={styles.actions}>
        <button type="button" className={styles.back} onClick={onBack}>
          {t.stepBack}
        </button>
        <button type="button" className={styles.start} onClick={onStart}>
          {t.stepStart}
        </button>
      </div>
    </div>
  );
}
