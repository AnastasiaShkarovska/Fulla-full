import { FiltersIcon } from "./icons";
import { catalogTexts as t } from "./messages.uk";
import {
  HEADER_FILTERS_BUTTON_ID,
  headerFilters,
  useHeaderFiltersState,
} from "./headerFilters";
import styles from "./HeaderFiltersButton.module.css";

interface HeaderFiltersButtonViewProps {
  panelId: string;
  count: number;
  open: boolean;
  /** The thin bar of the scrolled header: the icon only (its name stays «Фільтри»). */
  compact: boolean;
  onToggle: () => void;
}

/**
 * «Фільтри» in the buyer header, next to «Категорії» and in its style: gold text with the filter
 * icon and a thin gold underline, no frame; the count of active filters as a small badge. A
 * disclosure for the page's filter panel (aria-expanded / aria-controls); the page closes the
 * panel on Esc, a click outside and a second click, and gives the focus back here. Its name is
 * in aria-label, because on a phone only the icon shows. Without hooks, for the tests.
 */
export function HeaderFiltersButtonView({
  panelId,
  count,
  open,
  compact,
  onToggle,
}: HeaderFiltersButtonViewProps) {
  return (
    <button
      id={HEADER_FILTERS_BUTTON_ID}
      type="button"
      className={styles.button}
      data-compact={compact || undefined}
      aria-expanded={open}
      aria-controls={panelId}
      aria-label={
        count > 0 ? `${t.filters}, ${t.activeFilters(count)}` : t.filters
      }
      title={t.filters}
      onClick={onToggle}
    >
      <FiltersIcon className={styles.icon} />
      <span className={styles.text}>{t.filters}</span>
      {count > 0 && (
        <>
          <span className={styles.badge} aria-hidden="true">
            {count}
          </span>
          <span className={styles.visuallyHidden}>
            {`, ${t.activeFilters(count)}`}
          </span>
        </>
      )}
    </button>
  );
}

/** Shown only while a page with filters is mounted (shared/headerFilters.ts). */
export function HeaderFiltersButton({
  compact = false,
}: {
  compact?: boolean;
}) {
  const { panelId, count, open } = useHeaderFiltersState();
  if (panelId === null) return null;
  return (
    <HeaderFiltersButtonView
      panelId={panelId}
      count={count}
      open={open}
      compact={compact}
      onToggle={headerFilters.toggle}
    />
  );
}
