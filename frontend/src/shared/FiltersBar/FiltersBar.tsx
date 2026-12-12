import { ChevronDownIcon, FiltersIcon } from "../icons";
import { filtersBarTexts as t } from "../messages";
import {
  FILTERS_BAR_ATTRIBUTE,
  FILTERS_BUTTON_ID,
  headerFilters,
  useHeaderFiltersState,
} from "../headerFilters";
import styles from "./FiltersBar.module.css";

/** The quick chips after «Фільтри · N», in this order; each is a group of the filter panel. */
export const FILTER_SECTIONS = ["size", "color", "price", "brand"] as const;
export type FilterSection = (typeof FILTER_SECTIONS)[number];

/** Which sections have a choice now (the chip is then dark, like «Фільтри»). */
export type ActiveSections = Readonly<Record<FilterSection, boolean>>;

/**
 * The heading button of a section's group in the panel (features/catalog/FilterGroup:
 * `${panelId}-${section}-button`). The panel is the page's; the row only knows the id scheme.
 */
export function sectionButtonId(panelId: string, section: FilterSection) {
  return `${panelId}-${section}-button`;
}

/** How many frames to wait for the panel to mount after it opens. */
const SECTION_WAIT_FRAMES = 10;

/**
 * A quick chip: the panel opens (or stays open) and its section comes into view, expanded,
 * with the focus on its heading. A page without that group (no brands yet) only opens.
 */
export function openFilterSection(panelId: string, section: FilterSection) {
  headerFilters.open();
  let frames = 0;
  const reveal = () => {
    const heading = document.getElementById(sectionButtonId(panelId, section));
    if (heading === null) {
      frames += 1;
      if (frames < SECTION_WAIT_FRAMES) requestAnimationFrame(reveal);
      return;
    }
    if (heading.getAttribute("aria-expanded") === "false") heading.click();
    heading.scrollIntoView({ block: "nearest" });
    heading.focus({ preventScroll: true });
  };
  requestAnimationFrame(reveal);
}

interface FiltersBarViewProps {
  panelId: string;
  /** Active filters of the page: «Фільтри · N» (no N at 0). */
  count: number;
  active: ActiveSections;
  open: boolean;
  onToggle: () => void;
  onSection: (section: FilterSection) => void;
  className?: string;
}

/**
 * The row of filter chips a page renders over its content (the catalogue, /search, /feed):
 * dark «Фільтри · N» opens and closes the page's filter panel (a disclosure: aria-expanded /
 * aria-controls; the focus comes back here when the panel closes), then white «Розмір ⌄»,
 * «Колір ⌄», «Ціна ⌄», «Бренд ⌄» open the same panel at their section; a chip whose section
 * has a choice is dark too. One line; on a phone it scrolls sideways. Hook-free, for the tests.
 */
export function FiltersBarView({
  panelId,
  count,
  active,
  open,
  onToggle,
  onSection,
  className,
}: FiltersBarViewProps) {
  const rootProps = { [FILTERS_BAR_ATTRIBUTE]: "" };
  return (
    <div
      {...rootProps}
      role="group"
      aria-label={t.label}
      className={
        className === undefined ? styles.bar : `${styles.bar} ${className}`
      }
    >
      <button
        id={FILTERS_BUTTON_ID}
        type="button"
        className={styles.chip}
        data-active=""
        aria-expanded={open}
        aria-controls={panelId}
        aria-label={
          count > 0 ? `${t.filters}, ${t.activeFilters(count)}` : t.filters
        }
        onClick={onToggle}
      >
        <FiltersIcon className={styles.icon} />
        <span>{count > 0 ? t.filtersCount(count) : t.filters}</span>
      </button>
      {FILTER_SECTIONS.map((section) => (
        <button
          key={section}
          type="button"
          className={styles.chip}
          data-active={active[section] ? "" : undefined}
          aria-controls={panelId}
          aria-label={
            active[section] ? `${t[section]}, ${t.chosen}` : undefined
          }
          onClick={() => onSection(section)}
        >
          <span>{t[section]}</span>
          <ChevronDownIcon className={styles.chevron} />
        </button>
      ))}
    </div>
  );
}

interface FiltersBarProps {
  /** The id the page gives its FilterPanel (and to useHeaderFilters). */
  panelId: string;
  count: number;
  active: ActiveSections;
  className?: string;
}

/** The row with the store's open state (shared/headerFilters.ts). */
export function FiltersBar({
  panelId,
  count,
  active,
  className,
}: FiltersBarProps) {
  const { open, panelId: owner } = useHeaderFiltersState();
  return (
    <FiltersBarView
      panelId={panelId}
      count={count}
      active={active}
      open={open && owner === panelId}
      onToggle={headerFilters.toggle}
      onSection={(section) => openFilterSection(panelId, section)}
      className={className}
    />
  );
}
