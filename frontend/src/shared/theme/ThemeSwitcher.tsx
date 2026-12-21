import { useId, useRef, type KeyboardEvent, type ReactNode } from "react";
import { useBuyerSession } from "../buyerSession";
import { EyeIcon, MoonIcon, SunIcon } from "../icons";
import { themeTexts as t } from "../messages";
import {
  chooseTheme,
  THEME_CHOICES,
  useThemeChoice,
  type ThemeChoice,
} from "./theme";
import styles from "./ThemeSwitcher.module.css";

const ICONS: Record<ThemeChoice, ReactNode> = {
  auto: <SunIcon />,
  dark: <MoonIcon />,
  eye: <EyeIcon />,
};

/**
 * The radio group's keys: ←/↑ the previous choice, →/↓ the next one (wrapping), Home / End the
 * first / last. null = not a key of the group.
 */
export function themeAfterKey(
  current: ThemeChoice,
  key: string,
): ThemeChoice | null {
  const index = THEME_CHOICES.indexOf(current);
  const last = THEME_CHOICES.length - 1;
  switch (key) {
    case "ArrowLeft":
    case "ArrowUp":
      return THEME_CHOICES[index === 0 ? last : index - 1] ?? null;
    case "ArrowRight":
    case "ArrowDown":
      return THEME_CHOICES[index === last ? 0 : index + 1] ?? null;
    case "Home":
      return THEME_CHOICES[0] ?? null;
    case "End":
      return THEME_CHOICES[last] ?? null;
    default:
      return null;
  }
}

/** «Тема сайту» with the store and the account: the side menu (☰) and /account. */
export function ThemeSwitcher({ className }: { className?: string }) {
  const choice = useThemeChoice();
  const { isLoggedIn } = useBuyerSession();
  return (
    <ThemeSwitcherView
      className={className}
      value={choice}
      onChange={(next) => void chooseTheme(next, isLoggedIn)}
    />
  );
}

export interface ThemeSwitcherViewProps {
  value: ThemeChoice;
  onChange: (next: ThemeChoice) => void;
  className?: string;
}

/**
 * A segmented control of three radios of equal width, one row on a phone too (hook-light; the
 * tests render it in node). Only the chosen one is in the tab order; the arrow keys choose and
 * move the focus (WAI-ARIA radio group). The first one, "auto", is «Світла» with a sun: always
 * the light theme.
 */
export function ThemeSwitcherView({
  value,
  onChange,
  className,
}: ThemeSwitcherViewProps) {
  const labelId = useId();
  const group = useRef<HTMLDivElement>(null);
  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    const next = themeAfterKey(value, event.key);
    if (next === null) return;
    event.preventDefault();
    onChange(next);
    group.current
      ?.querySelector<HTMLButtonElement>(`[data-theme-choice="${next}"]`)
      ?.focus();
  };
  return (
    <div className={`${styles.switcher} ${className ?? ""}`}>
      <span id={labelId} className={styles.label}>
        {t.title}
      </span>
      <div
        ref={group}
        role="radiogroup"
        aria-labelledby={labelId}
        className={styles.group}
        onKeyDown={onKeyDown}
      >
        {THEME_CHOICES.map((choice) => {
          const checked = choice === value;
          return (
            <button
              key={choice}
              type="button"
              role="radio"
              aria-checked={checked}
              tabIndex={checked ? 0 : -1}
              className={styles.option}
              data-theme-choice={choice}
              onClick={() => onChange(choice)}
            >
              <span className={styles.icon} aria-hidden="true">
                {ICONS[choice]}
              </span>
              <span className={styles.text}>{t.choices[choice]}</span>
            </button>
          );
        })}
      </div>
    </div>
  );
}
