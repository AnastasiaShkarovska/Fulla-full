import {
  useEffect,
  useId,
  useReducer,
  useRef,
  useState,
  type KeyboardEvent,
  type Ref,
} from "react";
import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { useNavigate } from "react-router";
import { getSearchSuggestions } from "../../api/client";
import { CloseIcon, SearchIcon } from "../../shared/icons";
import { searchTexts as t } from "../../shared/messages.uk";
import { formatPrice } from "../../shared/price";
import { highlight } from "./highlight";
import { addRecent, readRecent, removeRecent } from "./recentSearches";
import {
  CLOSED,
  enterTarget,
  groupLabel,
  recentQueryOf,
  searchBoxReducer,
  searchOptions,
  type SearchBoxEvent,
  type SearchBoxState,
  type SearchOption,
} from "./searchBoxState";
import { cleanQuery, isSearchable, MAX_QUERY } from "./searchParams";
import { SUGGEST_DEBOUNCE_MS, useDebouncedValue } from "./useDebouncedValue";
import styles from "./SearchBox.module.css";

/**
 * The magnifier of the buyer header (ADR-0025) and the search box it opens: a field with
 * suggestions under it while typing (brands, categories, products; recent searches when it is
 * empty), full screen on a phone. Escape or ✕ closes it and gives the focus back to the button.
 */
export function SearchButton({ className }: { className?: string }) {
  const [state, dispatch] = useReducer(searchBoxReducer, CLOSED);
  const buttonRef = useRef<HTMLButtonElement>(null);
  const close = () => {
    dispatch({ type: "close" });
    buttonRef.current?.focus();
  };
  return (
    <li>
      <button
        ref={buttonRef}
        type="button"
        className={`${className ?? ""} ${styles.openButton ?? ""}`}
        aria-label={t.open}
        title={t.open}
        aria-haspopup="dialog"
        aria-expanded={state.open}
        onClick={() => dispatch({ type: "open" })}
      >
        <SearchIcon className={styles.openIcon} />
      </button>
      {state.open && (
        <SearchDialog state={state} dispatch={dispatch} onClose={close} />
      )}
    </li>
  );
}

function SearchDialog({
  state,
  dispatch,
  onClose,
}: {
  state: SearchBoxState;
  dispatch: (event: SearchBoxEvent) => void;
  onClose: () => void;
}) {
  const navigate = useNavigate();
  const [recent, setRecent] = useState(() => readRecent());
  const typed = cleanQuery(state.query);
  const debounced = useDebouncedValue(typed, SUGGEST_DEBOUNCE_MS);
  const suggest = useQuery({
    queryKey: ["searchSuggest", debounced],
    queryFn: () => getSearchSuggestions(debounced),
    enabled: isSearchable(debounced),
    staleTime: 30_000,
    placeholderData: keepPreviousData,
  });
  const options = searchOptions(
    state.query,
    isSearchable(typed) ? suggest.data : undefined,
    recent,
  );

  // Escape closes the box wherever the focus is inside it.
  useEffect(() => {
    function onKey(event: globalThis.KeyboardEvent) {
      if (event.key === "Escape") onClose();
    }
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [onClose]);

  const choose = (option: SearchOption) => {
    const query = recentQueryOf(option, state.query);
    if (query !== null) setRecent(addRecent(query));
    dispatch({ type: "close" });
    void navigate(option.href);
  };

  const status = !isSearchable(typed)
    ? typed === ""
      ? "idle"
      : "short"
    : suggest.isFetching && suggest.data === undefined
      ? "loading"
      : "ready";

  return (
    <SearchBoxView
      state={state}
      options={options}
      status={status}
      onType={(query) => dispatch({ type: "type", query })}
      onClear={() => dispatch({ type: "clear" })}
      onKey={(event) => {
        if (event.key === "Enter") {
          event.preventDefault();
          const target = enterTarget(state, options);
          if (target !== null) choose(target);
          return;
        }
        if (event.key === "ArrowDown" || event.key === "ArrowUp") {
          event.preventDefault();
          dispatch({ type: "key", key: event.key, count: options.length });
        }
      }}
      onHover={(index) => dispatch({ type: "hover", index })}
      onChoose={choose}
      onRemoveRecent={(query) => setRecent(removeRecent(query))}
      onClose={onClose}
    />
  );
}

export interface SearchBoxViewProps {
  state: SearchBoxState;
  options: readonly SearchOption[];
  /** idle = empty field; short = fewer than 2 letters; loading = first suggestions on their way. */
  status: "idle" | "short" | "loading" | "ready";
  onType: (query: string) => void;
  onClear: () => void;
  onKey: (event: KeyboardEvent<HTMLInputElement>) => void;
  onHover: (index: number) => void;
  onChoose: (option: SearchOption) => void;
  onRemoveRecent: (query: string) => void;
  onClose: () => void;
  inputRef?: Ref<HTMLInputElement>;
}

/** The markup without hooks but useId (the tests render it in node). */
export function SearchBoxView({
  state,
  options,
  status,
  onType,
  onClear,
  onKey,
  onHover,
  onChoose,
  onRemoveRecent,
  onClose,
  inputRef,
}: SearchBoxViewProps) {
  const id = useId();
  const listId = `${id}-list`;
  const optionId = (index: number) => `${id}-option-${index}`;
  const active = options[state.active];
  const groups = groupOptions(options);
  const onlyAll = options.length === 1 && options[0]?.kind === "all";

  return (
    <div className={styles.layer}>
      <div className={styles.backdrop} aria-hidden="true" onClick={onClose} />
      <div
        className={styles.dialog}
        role="dialog"
        aria-modal="true"
        aria-label={t.dialogLabel}
      >
        <div className={styles.bar}>
          <SearchIcon className={styles.fieldIcon} />
          <input
            ref={inputRef}
            className={styles.input}
            type="search"
            enterKeyHint="search"
            role="combobox"
            aria-label={t.inputLabel}
            aria-expanded={options.length > 0}
            aria-controls={listId}
            aria-autocomplete="list"
            aria-activedescendant={
              active === undefined ? undefined : optionId(state.active)
            }
            placeholder={t.placeholder}
            maxLength={MAX_QUERY}
            autoComplete="off"
            spellCheck={false}
            // The box opens on a click: the field takes the focus at once.
            autoFocus
            value={state.query}
            onChange={(event) => onType(event.target.value)}
            onKeyDown={onKey}
          />
          {state.query !== "" && (
            <button
              type="button"
              className={styles.clear}
              aria-label={t.clear}
              title={t.clear}
              onClick={onClear}
            >
              <CloseIcon className={styles.smallIcon} />
            </button>
          )}
          <button
            type="button"
            className={styles.close}
            aria-label={t.close}
            title={t.close}
            onClick={onClose}
          >
            <CloseIcon className={styles.closeIcon} />
          </button>
        </div>

        {status === "short" && (
          <p className={styles.hint} role="status">
            {t.tooShort}
          </p>
        )}
        {status === "loading" && (
          <p className={styles.hint} role="status">
            {t.loading}
          </p>
        )}
        {status === "ready" && onlyAll && (
          <p className={styles.hint} role="status">
            {t.noSuggestions}
          </p>
        )}

        <ul
          id={listId}
          role="listbox"
          aria-label={t.suggestionsLabel}
          className={styles.list}
        >
          {groups.map((group) => (
            <li key={group.key} role="none" className={styles.group}>
              {group.label !== null && (
                <p
                  className={styles.groupTitle}
                  id={`${id}-${group.key}`}
                  aria-hidden="true"
                >
                  {group.label}
                </p>
              )}
              <ul
                role="group"
                aria-label={group.label ?? t.showAll}
                className={styles.groupList}
              >
                {group.items.map(({ option, index }) => (
                  <li
                    key={option.id}
                    id={optionId(index)}
                    role="option"
                    aria-selected={index === state.active}
                    className={styles.option}
                    data-kind={option.kind}
                    // Keeps the focus in the field: the click still chooses.
                    onMouseDown={(event) => event.preventDefault()}
                    onMouseEnter={() => onHover(index)}
                    onClick={() => onChoose(option)}
                  >
                    <OptionContent option={option} query={state.query} />
                    {option.kind === "recent" && (
                      <button
                        type="button"
                        className={styles.remove}
                        aria-label={t.removeRecent(option.query)}
                        title={t.removeRecent(option.query)}
                        tabIndex={-1}
                        onClick={(event) => {
                          event.stopPropagation();
                          onRemoveRecent(option.query);
                        }}
                      >
                        <CloseIcon className={styles.smallIcon} />
                      </button>
                    )}
                  </li>
                ))}
              </ul>
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}

function OptionContent({
  option,
  query,
}: {
  option: SearchOption;
  query: string;
}) {
  switch (option.kind) {
    case "recent":
      return (
        <span className={styles.text}>
          <SearchIcon className={styles.smallIcon} /> {option.query}
        </span>
      );
    case "brand":
      return (
        <span className={styles.text}>
          <Marked text={option.collection ?? option.label} query={query} />
          {option.collection !== null && (
            <span className={styles.muted}> · {option.label}</span>
          )}
          <span className={styles.count}>{t.brandCount(option.count)}</span>
        </span>
      );
    case "category":
      return (
        <span className={styles.text}>
          <Marked text={option.label} query={query} />
          <span className={styles.count}>{t.brandCount(option.count)}</span>
        </span>
      );
    case "product":
      return (
        <span className={styles.product}>
          <img
            className={styles.thumb}
            src={option.card.photoUrl}
            alt=""
            loading="lazy"
            referrerPolicy="no-referrer"
          />
          <span className={styles.productText}>
            <span className={styles.productName}>
              <Marked text={option.card.name} query={query} />
            </span>
            <span className={styles.muted}>{option.card.brandName}</span>
          </span>
          <span className={styles.price}>
            {formatPrice(option.card.priceUah)}
          </span>
        </span>
      );
    case "all":
      return <span className={styles.all}>{t.showAllFor(option.query)}</span>;
  }
}

/** The text with the typed words in <mark>. */
function Marked({ text, query }: { text: string; query: string }) {
  return (
    <>
      {highlight(text, query).map((segment, index) =>
        segment.match ? (
          <mark key={index} className={styles.mark}>
            {segment.text}
          </mark>
        ) : (
          <span key={index}>{segment.text}</span>
        ),
      )}
    </>
  );
}

interface Group {
  key: string;
  label: string | null;
  items: { option: SearchOption; index: number }[];
}

/** Consecutive rows of one kind under one heading, with their index in the listbox. */
function groupOptions(options: readonly SearchOption[]): Group[] {
  const groups: Group[] = [];
  options.forEach((option, index) => {
    const last = groups[groups.length - 1];
    if (last !== undefined && last.key === option.kind) {
      last.items.push({ option, index });
    } else {
      groups.push({
        key: option.kind,
        label: groupLabel(option.kind),
        items: [{ option, index }],
      });
    }
  });
  return groups;
}
