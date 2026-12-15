import {
  useEffect,
  useId,
  useRef,
  useState,
  type KeyboardEvent,
  type ReactNode,
} from "react";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import {
  ALL_UKRAINE,
  REGIONS,
  cityByKey,
  citiesOf,
  sameSelection,
  searchKey,
  selectionLabel,
  selectionToString,
  type City,
  type CitySelection,
} from "./cities";
import {
  CheckIcon,
  ChevronDownIcon,
  ChevronRightIcon,
  GlobeIcon,
  SearchIcon,
} from "./icons";
import { headerTexts as t } from "./messages";
import styles from "./CityPicker.module.css";

/* ---------- The list: pure, so search and order are tested without a DOM ---------- */

export type PickerItem =
  | { kind: "header"; id: string; label: string }
  | {
      kind: "option";
      id: string;
      label: string;
      selection: CitySelection;
      /** Under a region header (indented). */
      nested: boolean;
    };

function optionId(selection: CitySelection): string {
  return `city-option-${selectionToString(selection).replace(":", "-")}`;
}

/**
 * «Уся Україна» first, then every region as a header with «Уся <область>» (when it has more
 * than one city) and its cities. A query keeps a region whole when its name matches, otherwise
 * only its matching cities (under the region's header).
 */
export function pickerItems(query: string): PickerItem[] {
  const q = searchKey(query);
  const items: PickerItem[] = [];
  if (q === "" || searchKey(t.cityAll).includes(q)) {
    items.push({
      kind: "option",
      id: optionId(ALL_UKRAINE),
      label: t.cityAll,
      selection: ALL_UKRAINE,
      nested: false,
    });
  }
  for (const region of REGIONS) {
    const cities = citiesOf(region.key);
    const regionMatches = q === "" || searchKey(region.name).includes(q);
    const shown = regionMatches
      ? cities
      : cities.filter((city) => searchKey(city.name).includes(q));
    if (shown.length === 0) continue;
    items.push({
      kind: "header",
      id: `city-region-${region.key}`,
      label: region.name,
    });
    if (regionMatches && cities.length > 1) {
      const selection: CitySelection = { kind: "region", key: region.key };
      items.push({
        kind: "option",
        id: optionId(selection),
        label: t.cityWholeRegion(region.name),
        selection,
        nested: true,
      });
    }
    for (const city of shown) {
      const selection: CitySelection = { kind: "city", key: city.key };
      items.push({
        kind: "option",
        id: optionId(selection),
        label: city.name,
        selection,
        nested: true,
      });
    }
  }
  return items;
}

export function pickerOptions(items: readonly PickerItem[]) {
  return items.filter(
    (item): item is Extract<PickerItem, { kind: "option" }> =>
      item.kind === "option",
  );
}

/** Arrows over the options only (headers are skipped); no wrap-around, like a native select. */
export function nextActive(
  active: number,
  key: string,
  count: number,
): number | null {
  if (count === 0) return null;
  switch (key) {
    case "ArrowDown":
      return Math.min(active + 1, count - 1);
    case "ArrowUp":
      return Math.max(active - 1, 0);
    case "Home":
      return 0;
    case "End":
      return count - 1;
    default:
      return null;
  }
}

/** The chips over the list: the five biggest cities, in this order. */
export const POPULAR_CITY_KEYS = [
  "kyiv",
  "lviv",
  "odesa",
  "dnipro",
  "kharkiv",
] as const;

/** The popular cities that the directory has (all five, unless one is renamed). */
export function popularCities(): City[] {
  return POPULAR_CITY_KEYS.map((key) => cityByKey(key)).filter(
    (city): city is City => city !== undefined,
  );
}

/** The region the chosen place lies in (opened when the list opens), if any. */
export function regionOfSelection(selection: CitySelection): string | null {
  if (selection.kind === "region") return selection.key;
  if (selection.kind === "city")
    return cityByKey(selection.key)?.regionKey ?? null;
  return null;
}

/** The marker of the buttons ↑ / ↓ move between while no text is typed. */
const ITEM_ATTRIBUTE = "data-city-item";

/**
 * ↑ / ↓ / Home / End over the visible buttons of the open picker (chips, «Уся Україна», the
 * regions and the cities of the open one): the index of the next one to focus; ↑ on the first
 * gives -1 (back to the search field). Anything else: null.
 */
export function nextItem(
  current: number,
  key: string,
  count: number,
): number | null {
  if (count === 0) return null;
  switch (key) {
    case "ArrowDown":
      return Math.min(current + 1, count - 1);
    case "ArrowUp":
      return current - 1;
    case "Home":
      return 0;
    case "End":
      return count - 1;
    default:
      return null;
  }
}

/* ---------- The component ---------- */

interface CityPickerProps {
  value: CitySelection;
  onChange: (selection: CitySelection) => void;
  /** Before the value inside the button (the pin). */
  icon?: ReactNode;
  className?: string;
  buttonClassName?: string;
  /** Extra class of the open popup (its placement in the consumer). */
  popupClassName?: string;
}

/**
 * «Місто» of the buyer header: a button with the chosen place («Львів», «Львівська обл.»,
 * «Уся Україна») that opens a white card under it, its right edge on the button's: «Знайти
 * місто», the chips of the popular cities, «Уся Україна» and the regions, each opening its
 * cities in place. While text is typed the card shows the search results instead (a combobox
 * over a listbox: arrows, Enter). Esc or a click outside closes it and the focus returns to the
 * button.
 */
export function CityPicker({
  value,
  onChange,
  icon,
  className,
  buttonClassName,
  popupClassName,
}: CityPickerProps) {
  const id = useId();
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [active, setActive] = useState(0);
  const [openRegion, setOpenRegion] = useState<string | null>(null);
  const rootRef = useRef<HTMLDivElement>(null);
  const buttonRef = useRef<HTMLButtonElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const listRef = useRef<HTMLDivElement>(null);
  const popupRef = useRef<HTMLDivElement>(null);
  const reduceMotion = useReducedMotion() ?? false;

  const items = pickerItems(query);
  const options = pickerOptions(items);
  const activeOption = options[Math.min(active, options.length - 1)];
  const searching = query.trim() !== "";

  function openList() {
    setQuery("");
    setActive(0);
    setOpenRegion(regionOfSelection(value));
    setOpen(true);
  }

  function close(focusButton: boolean) {
    setOpen(false);
    if (focusButton) buttonRef.current?.focus();
  }

  function pick(selection: CitySelection) {
    onChange(selection);
    close(true);
  }

  useEffect(() => {
    if (!open) return;
    inputRef.current?.focus();
    function onPointerDown(event: PointerEvent) {
      const target = event.target as Element | null;
      if (rootRef.current?.contains(target)) return;
      setOpen(false);
      // Back to «КИЇВ ⌄», unless the click went to something that takes the focus itself.
      if (!target?.closest("a, button, input, select, textarea, [tabindex]")) {
        buttonRef.current?.focus();
      }
    }
    document.addEventListener("pointerdown", onPointerDown);
    return () => document.removeEventListener("pointerdown", onPointerDown);
  }, [open]);

  // The highlighted result stays in view while moving with the keyboard.
  useEffect(() => {
    if (!open || !searching || activeOption === undefined) return;
    const element = listRef.current?.querySelector(
      `#${CSS.escape(activeOption.id)}`,
    );
    element?.scrollIntoView?.({ block: "nearest" });
  }, [open, searching, activeOption]);

  /** The buttons ↑ / ↓ move between, in the order on screen. */
  function browseItems(): HTMLElement[] {
    return Array.from(
      popupRef.current?.querySelectorAll<HTMLElement>(`[${ITEM_ATTRIBUTE}]`) ??
        [],
    );
  }

  function onInputKeyDown(event: KeyboardEvent<HTMLInputElement>) {
    if (event.key === "Escape") {
      event.preventDefault();
      event.stopPropagation();
      close(true);
      return;
    }
    if (!searching) {
      // No text: ↓ goes into the chips and the list.
      if (event.key === "ArrowDown") {
        event.preventDefault();
        browseItems()[0]?.focus();
      }
      return;
    }
    if (event.key === "Enter") {
      event.preventDefault();
      if (activeOption !== undefined) pick(activeOption.selection);
      return;
    }
    const next = nextActive(active, event.key, options.length);
    if (next !== null && event.key.startsWith("Arrow")) {
      event.preventDefault();
      setActive(next);
    }
  }

  /** ↑ / ↓ / Home / End and Esc on the buttons of the card. */
  function onPopupKeyDown(event: KeyboardEvent<HTMLDivElement>) {
    if (event.target === inputRef.current) return;
    if (event.key === "Escape") {
      event.preventDefault();
      event.stopPropagation();
      close(true);
      return;
    }
    const buttons = browseItems();
    const current = buttons.indexOf(event.target as HTMLElement);
    if (current < 0) return;
    const next = nextItem(current, event.key, buttons.length);
    if (next === null) return;
    event.preventDefault();
    if (next < 0) inputRef.current?.focus();
    else buttons[next]?.focus();
  }

  const label = selectionLabel(value, t.cityAll);
  return (
    <div
      ref={rootRef}
      className={`${styles.root} ${className ?? ""}`}
      onBlur={(event) => {
        // The focus left the picker (Tab past the last city): close without taking it back.
        if (open && !rootRef.current?.contains(event.relatedTarget as Node)) {
          if (event.relatedTarget !== null) setOpen(false);
        }
      }}
    >
      <span id={`${id}-label`} className={styles.visuallyHidden}>
        {t.city}
      </span>
      <button
        ref={buttonRef}
        type="button"
        className={`${styles.button} ${buttonClassName ?? ""}`}
        title={t.city}
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-labelledby={`${id}-label ${id}-button`}
        id={`${id}-button`}
        onClick={() => (open ? close(false) : openList())}
        onKeyDown={(event) => {
          if (!open && (event.key === "ArrowDown" || event.key === "ArrowUp")) {
            event.preventDefault();
            openList();
          }
        }}
      >
        {icon}
        <span className={styles.value}>{label}</span>
        <ChevronDownIcon className={styles.chevron} />
      </button>
      <AnimatePresence>
        {open && (
          <motion.div
            ref={popupRef}
            className={`${styles.popup} ${popupClassName ?? ""}`}
            role="dialog"
            aria-labelledby={`${id}-label`}
            onKeyDown={onPopupKeyDown}
            initial={{ opacity: 0, y: reduceMotion ? 0 : -4 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0 }}
            transition={{ duration: reduceMotion ? 0 : 0.15 }}
          >
            <CityPickerPanel
              id={id}
              query={query}
              onQuery={(text) => {
                setQuery(text);
                setActive(0);
              }}
              items={items}
              activeId={activeOption?.id}
              value={value}
              onPick={pick}
              onHover={(optionIndex) => setActive(optionIndex)}
              openRegion={openRegion}
              onToggleRegion={(key) =>
                setOpenRegion((current) => (current === key ? null : key))
              }
              onInputKeyDown={onInputKeyDown}
              inputRef={inputRef}
              listRef={listRef}
            />
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

interface CityPickerPanelProps {
  id: string;
  query: string;
  onQuery: (text: string) => void;
  items: readonly PickerItem[];
  activeId: string | undefined;
  value: CitySelection;
  onPick: (selection: CitySelection) => void;
  onHover: (optionIndex: number) => void;
  /** The region whose cities are shown under it (no text typed); null = all closed. */
  openRegion?: string | null;
  onToggleRegion?: (regionKey: string) => void;
  onInputKeyDown?: (event: KeyboardEvent<HTMLInputElement>) => void;
  inputRef?: React.Ref<HTMLInputElement>;
  listRef?: React.Ref<HTMLDivElement>;
}

/** Hook-free markup of the open picker (rendered by the tests without a DOM). */
export function CityPickerPanel({
  id,
  query,
  onQuery,
  items,
  activeId,
  value,
  onPick,
  onHover,
  openRegion = null,
  onToggleRegion = () => {},
  onInputKeyDown,
  inputRef,
  listRef,
}: CityPickerPanelProps) {
  const listId = `${id}-list`;
  const searching = query.trim() !== "";
  return (
    <>
      <div className={styles.searchBox}>
        <SearchIcon className={styles.searchIcon} />
        <input
          ref={inputRef}
          type="search"
          className={styles.search}
          role="combobox"
          aria-label={t.citySearch}
          placeholder={t.citySearch}
          aria-expanded={searching}
          aria-controls={searching ? listId : undefined}
          aria-autocomplete="list"
          aria-activedescendant={searching ? activeId : undefined}
          value={query}
          onChange={(event) => onQuery(event.target.value)}
          onKeyDown={onInputKeyDown}
          autoComplete="off"
        />
      </div>
      {searching ? (
        <SearchResults
          listId={listId}
          items={items}
          activeId={activeId}
          value={value}
          onPick={onPick}
          onHover={onHover}
          listRef={listRef}
        />
      ) : (
        <Browse
          id={id}
          value={value}
          onPick={onPick}
          openRegion={openRegion}
          onToggleRegion={onToggleRegion}
          listRef={listRef}
        />
      )}
    </>
  );
}

/** No text typed: the popular chips, «Уся Україна» and the regions. */
function Browse({
  id,
  value,
  onPick,
  openRegion,
  onToggleRegion,
  listRef,
}: {
  id: string;
  value: CitySelection;
  onPick: (selection: CitySelection) => void;
  openRegion: string | null;
  onToggleRegion: (regionKey: string) => void;
  listRef?: React.Ref<HTMLDivElement>;
}) {
  const item = { [ITEM_ATTRIBUTE]: "" };
  const allChosen = sameSelection(ALL_UKRAINE, value);
  return (
    <>
      <div className={styles.fixed}>
        <p id={`${id}-popular`} className={styles.caption}>
          {t.cityPopular}
        </p>
        <ul className={styles.chips} aria-labelledby={`${id}-popular`}>
          {popularCities().map((city) => {
            const selection: CitySelection = { kind: "city", key: city.key };
            const chosen = sameSelection(selection, value);
            return (
              <li key={city.key}>
                <button
                  type="button"
                  className={styles.chip}
                  aria-pressed={chosen}
                  onClick={() => onPick(selection)}
                  {...item}
                >
                  {chosen && <CheckIcon className={styles.chipCheck} />}
                  {city.name}
                </button>
              </li>
            );
          })}
        </ul>
        <button
          type="button"
          className={styles.row}
          aria-pressed={allChosen}
          onClick={() => onPick(ALL_UKRAINE)}
          {...item}
        >
          <GlobeIcon className={styles.rowIcon} />
          <span className={styles.optionLabel}>{t.cityAll}</span>
          {allChosen && <CheckIcon className={styles.check} />}
        </button>
      </div>
      <div ref={listRef} className={styles.scroll}>
        <ul className={styles.regions} aria-label={t.cityRegions}>
          {REGIONS.map((region) => {
            const cities = citiesOf(region.key);
            const expanded = openRegion === region.key;
            const regionId = `${id}-region-${region.key}`;
            const places: { label: string; selection: CitySelection }[] = [
              ...(cities.length > 1
                ? [
                    {
                      label: t.cityWholeRegion(region.name),
                      selection: { kind: "region", key: region.key } as const,
                    },
                  ]
                : []),
              ...cities.map((city) => ({
                label: city.name,
                selection: { kind: "city", key: city.key } as const,
              })),
            ];
            return (
              <li key={region.key}>
                <button
                  type="button"
                  className={styles.regionRow}
                  aria-expanded={expanded}
                  aria-controls={regionId}
                  onClick={() => onToggleRegion(region.key)}
                  {...item}
                >
                  <span className={styles.optionLabel}>{region.name}</span>
                  <ChevronRightIcon className={styles.regionChevron} />
                </button>
                {expanded && (
                  <ul id={regionId} className={styles.regionCities}>
                    {places.map((place) => {
                      const chosen = sameSelection(place.selection, value);
                      return (
                        <li key={selectionToString(place.selection)}>
                          <button
                            type="button"
                            className={styles.cityRow}
                            aria-pressed={chosen}
                            onClick={() => onPick(place.selection)}
                            {...item}
                          >
                            <span className={styles.optionLabel}>
                              {place.label}
                            </span>
                            {chosen && <CheckIcon className={styles.check} />}
                          </button>
                        </li>
                      );
                    })}
                  </ul>
                )}
              </li>
            );
          })}
        </ul>
      </div>
    </>
  );
}

/** Text typed: the results of pickerItems as a listbox, each place with its region under it. */
function SearchResults({
  listId,
  items,
  activeId,
  value,
  onPick,
  onHover,
  listRef,
}: {
  listId: string;
  items: readonly PickerItem[];
  activeId: string | undefined;
  value: CitySelection;
  onPick: (selection: CitySelection) => void;
  onHover: (optionIndex: number) => void;
  listRef?: React.Ref<HTMLDivElement>;
}) {
  // Options grouped under their region header, for role="group".
  const groups: { header: PickerItem | null; options: PickerItem[] }[] = [];
  for (const item of items) {
    if (item.kind === "header" || groups.length === 0) {
      groups.push({
        header: item.kind === "header" ? item : null,
        options: [],
      });
      if (item.kind === "header") continue;
    }
    groups[groups.length - 1]?.options.push(item);
  }
  let optionIndex = -1;
  return (
    <div
      ref={listRef}
      id={listId}
      role="listbox"
      aria-label={t.cityListLabel}
      className={`${styles.scroll} ${styles.list}`}
    >
      {items.length === 0 && <p className={styles.empty}>{t.cityEmpty}</p>}
      {groups.map((group, groupIndex) => {
        const options = group.options.map((item) => {
          if (item.kind !== "option") return null;
          optionIndex += 1;
          const index = optionIndex;
          const selected = sameSelection(item.selection, value);
          // A city: its region in grey under it («Уся … область» names it already).
          const region =
            item.selection.kind === "city" ? group.header?.label : undefined;
          return (
            <div
              key={item.id}
              id={item.id}
              role="option"
              aria-selected={selected}
              className={[
                styles.option,
                item.id === activeId ? styles.active : "",
              ].join(" ")}
              onPointerMove={() => onHover(index)}
              onClick={() => onPick(item.selection)}
            >
              <span className={styles.optionLabel}>
                <span className={styles.optionName}>{item.label}</span>
                {region !== undefined && (
                  <span className={styles.optionRegion}>{region}</span>
                )}
              </span>
              {selected && <CheckIcon className={styles.check} />}
            </div>
          );
        });
        return group.header === null ? (
          <div key={`g${groupIndex}`} role="presentation">
            {options}
          </div>
        ) : (
          <div
            key={group.header.id}
            role="group"
            aria-labelledby={group.header.id}
          >
            {/* Named for screen readers; on screen each city shows its region instead. */}
            <div
              id={group.header.id}
              role="presentation"
              className={styles.visuallyHidden}
            >
              {group.header.label}
            </div>
            {options}
          </div>
        );
      })}
    </div>
  );
}
