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
  citiesOf,
  sameSelection,
  searchKey,
  selectionLabel,
  selectionToString,
  type CitySelection,
} from "./cities";
import { CheckIcon, ChevronDownIcon } from "./icons";
import { headerTexts as t } from "./messages.uk";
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
 * «Уся Україна») that opens a search field over a grouped listbox (combobox pattern). Arrows /
 * Home / End move the highlight, Enter picks, Esc closes and returns the focus to the button.
 * The list scrolls inside; on a phone it takes the screen width minus the gutters.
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
  const rootRef = useRef<HTMLDivElement>(null);
  const buttonRef = useRef<HTMLButtonElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const listRef = useRef<HTMLDivElement>(null);
  const reduceMotion = useReducedMotion() ?? false;

  const items = pickerItems(query);
  const options = pickerOptions(items);
  const activeOption = options[Math.min(active, options.length - 1)];

  function openList() {
    const all = pickerOptions(pickerItems(""));
    setQuery("");
    setActive(
      Math.max(
        0,
        all.findIndex((o) => sameSelection(o.selection, value)),
      ),
    );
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
      if (!rootRef.current?.contains(event.target as Node)) setOpen(false);
    }
    document.addEventListener("pointerdown", onPointerDown);
    return () => document.removeEventListener("pointerdown", onPointerDown);
  }, [open]);

  // The highlighted option stays in view while moving with the keyboard.
  useEffect(() => {
    if (!open || activeOption === undefined) return;
    const element = listRef.current?.querySelector(
      `#${CSS.escape(activeOption.id)}`,
    );
    element?.scrollIntoView?.({ block: "nearest" });
  }, [open, activeOption]);

  function onInputKeyDown(event: KeyboardEvent<HTMLInputElement>) {
    if (event.key === "Escape") {
      event.preventDefault();
      event.stopPropagation();
      close(true);
      return;
    }
    if (event.key === "Enter") {
      event.preventDefault();
      if (activeOption !== undefined) pick(activeOption.selection);
      return;
    }
    if (event.key === "Tab") {
      setOpen(false);
      return;
    }
    const next = nextActive(active, event.key, options.length);
    if (next !== null && (event.key.startsWith("Arrow") || !query)) {
      event.preventDefault();
      setActive(next);
    }
  }

  const label = selectionLabel(value, t.cityAll);
  return (
    <div ref={rootRef} className={`${styles.root} ${className ?? ""}`}>
      <span id={`${id}-label`} className={styles.visuallyHidden}>
        {t.city}
      </span>
      <button
        ref={buttonRef}
        type="button"
        className={`${styles.button} ${buttonClassName ?? ""}`}
        title={t.city}
        aria-haspopup="listbox"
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
            className={`${styles.popup} ${popupClassName ?? ""}`}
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
  onInputKeyDown,
  inputRef,
  listRef,
}: CityPickerPanelProps) {
  const listId = `${id}-list`;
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
    <>
      <input
        ref={inputRef}
        type="search"
        className={styles.search}
        role="combobox"
        aria-label={t.citySearch}
        placeholder={t.citySearch}
        aria-expanded
        aria-controls={listId}
        aria-autocomplete="list"
        aria-activedescendant={activeId}
        value={query}
        onChange={(event) => onQuery(event.target.value)}
        onKeyDown={onInputKeyDown}
        autoComplete="off"
      />
      <div
        ref={listRef}
        id={listId}
        role="listbox"
        aria-label={t.cityListLabel}
        className={styles.list}
      >
        {items.length === 0 && <p className={styles.empty}>{t.cityEmpty}</p>}
        {groups.map((group, groupIndex) => {
          const options = group.options.map((item) => {
            if (item.kind !== "option") return null;
            optionIndex += 1;
            const index = optionIndex;
            const selected = sameSelection(item.selection, value);
            return (
              <div
                key={item.id}
                id={item.id}
                role="option"
                aria-selected={selected}
                className={[
                  styles.option,
                  item.nested ? styles.nested : "",
                  item.id === activeId ? styles.active : "",
                ].join(" ")}
                onPointerMove={() => onHover(index)}
                onClick={() => onPick(item.selection)}
              >
                <span className={styles.optionLabel}>{item.label}</span>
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
              <div
                id={group.header.id}
                role="presentation"
                className={styles.groupHeader}
              >
                {group.header.label}
              </div>
              {options}
            </div>
          );
        })}
      </div>
    </>
  );
}
