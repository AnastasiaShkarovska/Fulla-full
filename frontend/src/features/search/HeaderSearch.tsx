import {
  useContext,
  useEffect,
  useId,
  useReducer,
  useRef,
  useState,
  type FormEvent,
  type KeyboardEvent,
  type MouseEvent,
  type RefObject,
} from "react";
import {
  keepPreviousData,
  QueryClientContext,
  useQuery,
} from "@tanstack/react-query";
import { useLocation, useNavigate } from "react-router";
import { getSearchSuggestions } from "../../api/client";
import { ChevronLeftIcon, CloseIcon, SearchIcon } from "../../shared/icons";
import { searchTexts as t, voiceSearchTexts } from "../../shared/messages";
import { SalePrice } from "../../shared/SalePrice/SalePrice";
import { highlight } from "./highlight";
import { addRecent, readRecent, removeRecent } from "./recentSearches";
import {
  enterTarget,
  groupLabel,
  isEmpty,
  recentQueryOf,
  searchBoxReducer,
  searchOptions,
  type SearchBoxState,
  type SearchOption,
} from "./searchBoxState";
import { cleanQuery, isSearchable, MAX_QUERY, searchUrl } from "./searchParams";
import { SUGGEST_DEBOUNCE_MS, useDebouncedValue } from "./useDebouncedValue";
import { useVoiceSearch } from "./useVoiceSearch";
import { VoiceSearchButton, VoiceSearchError } from "./VoiceSearchButton";
import styles from "./HeaderSearch.module.css";

/** Where Enter (or «Знайти») leads: /search?q=…; null for an empty query (nothing happens). */
export function headerSearchTarget(raw: string): string | null {
  return cleanQuery(raw) === "" ? null : searchUrl(raw);
}

/** The query the field shows: the current one on /search, empty elsewhere. */
export function shownQuery(pathname: string, search: string): string {
  if (pathname !== "/search") return "";
  return new URLSearchParams(search).get("q") ?? "";
}

/**
 * What Esc does in the field: closes the open suggestions first (the text stays), then clears a
 * filled field; on an empty, closed field it is left alone (it may fold the expanded header).
 */
export function headerSearchEscape(
  state: SearchBoxState,
): "close" | "clear" | null {
  if (state.open) return "close";
  if (state.query !== "") return "clear";
  return null;
}

/** A pointer down on `target` is outside the field and its panel (it closes the panel). */
export function isOutside(
  root: { contains: (node: never) => boolean } | null,
  target: unknown,
): boolean {
  return root === null || !root.contains(target as never);
}

/** The panel is shown: open, and something to show (a searchable query or recent searches). */
export function panelShown(
  state: SearchBoxState,
  recent: readonly string[],
): boolean {
  if (!state.open) return false;
  const typed = cleanQuery(state.query);
  return isSearchable(typed) || (typed === "" && recent.length > 0);
}

/**
 * The search field of the buyer header (ADR-0025), centred under the logo: 🔍, the field and
 * the olive «Знайти». Enter or «Знайти» opens /search?q=… . While typing (from 2 letters,
 * 200 ms after the last key) a panel under the field suggests completions, categories and
 * brands, 3 products and «Усі N результатів →» (GET /api/search/suggest); an empty field
 * offers the recent searches. ↑/↓ move through them, Enter opens the highlighted one, Esc or a
 * click outside closes the panel. Phone and tablet: the panel takes the whole screen, «Назад»
 * closes it.
 */
export function HeaderSearch({ className }: { className?: string }) {
  const { pathname, search } = useLocation();
  const navigate = useNavigate();
  // Outside the app's QueryClientProvider (static renders in tests) there are no suggestions.
  const hasClient = useContext(QueryClientContext) !== undefined;
  const id = useId();
  const listId = `${id}-list`;
  const optionId = (index: number) => `${id}-option-${index}`;
  const rootRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  // The rows the panel shows now (the panel fills it), for the keys.
  const optionsRef = useRef<readonly SearchOption[]>([]);
  const urlQuery = shownQuery(pathname, search);
  const [state, dispatch] = useReducer(searchBoxReducer, {
    open: false,
    query: urlQuery,
    active: -1,
  });
  const [recent, setRecent] = useState<readonly string[]>([]);
  // A new URL (another query, another page) puts its query in the field and closes the panel.
  const [seen, setSeen] = useState(urlQuery);
  if (seen !== urlQuery) {
    setSeen(urlQuery);
    dispatch({ type: "set", query: urlQuery });
  }

  const voice = useVoiceSearch({
    onText: (text) => dispatch({ type: "type", query: text }),
    onDone: (text) => {
      // Never searches by itself: the text, the cursor at its end, the suggestions open.
      dispatch({ type: "type", query: text });
      const input = inputRef.current;
      if (input !== null) {
        input.focus();
        input.setSelectionRange(text.length, text.length);
      }
    },
    resetKey: pathname,
  });

  const shown = hasClient && panelShown(state, recent);
  const { stop: stopVoice } = voice;

  function close() {
    dispatch({ type: "close" });
    stopVoice();
  }

  // A click outside the field and its panel closes the panel.
  useEffect(() => {
    if (!state.open) return;
    function onPointerDown(event: PointerEvent) {
      if (!isOutside(rootRef.current, event.target)) return;
      dispatch({ type: "close" });
      stopVoice();
    }
    document.addEventListener("pointerdown", onPointerDown);
    return () => document.removeEventListener("pointerdown", onPointerDown);
  }, [state.open, stopVoice]);

  function choose(option: SearchOption) {
    const query = recentQueryOf(option, state.query);
    if (query !== null) setRecent(addRecent(query));
    close();
    inputRef.current?.blur();
    void navigate(option.href);
  }

  function go() {
    const target = headerSearchTarget(state.query);
    if (target === null) return;
    setRecent(addRecent(cleanQuery(state.query)));
    close();
    inputRef.current?.blur();
    void navigate(target);
  }

  function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    go();
  }

  function onKeyDown(event: KeyboardEvent<HTMLInputElement>) {
    if (event.key === "Escape") {
      if (voice.listening) {
        event.preventDefault();
        event.stopPropagation();
        stopVoice();
        return;
      }
      const action = headerSearchEscape(state);
      if (action === null) return;
      // Closes the panel or clears the field only; it does not also fold the expanded header.
      event.preventDefault();
      event.stopPropagation();
      if (action === "close") close();
      else dispatch({ type: "clear" });
      return;
    }
    if (event.key === "Enter") {
      event.preventDefault();
      const target = shown ? enterTarget(state, optionsRef.current) : null;
      if (target !== null && target.kind !== "all") choose(target);
      else go();
      return;
    }
    if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      event.preventDefault();
      dispatch({
        type: "key",
        key: event.key,
        count: optionsRef.current.length,
      });
    }
  }

  // A click anywhere on the field (outside the input and the buttons) puts the cursor in it.
  function onFieldClick(event: MouseEvent<HTMLFormElement>) {
    const target = event.target as Element;
    if (target.closest("input, button") === null) inputRef.current?.focus();
  }

  const active = shown && state.active >= 0 ? optionId(state.active) : null;

  return (
    <div
      ref={rootRef}
      className={`${styles.root} ${className ?? ""}`}
      data-open={shown || undefined}
    >
      <form
        role="search"
        className={styles.search}
        onSubmit={onSubmit}
        onClick={onFieldClick}
      >
        {/* Phone and tablet, panel open (full screen): «Назад» closes it. */}
        <button
          type="button"
          className={styles.back}
          aria-label={t.back}
          title={t.back}
          onClick={() => {
            close();
            inputRef.current?.blur();
          }}
        >
          <ChevronLeftIcon className={styles.icon} />
        </button>
        <SearchIcon className={`${styles.icon} ${styles.lens}`} />
        <input
          ref={inputRef}
          className={styles.input}
          type="search"
          enterKeyHint="search"
          role="combobox"
          aria-label={t.fieldLabel}
          aria-expanded={shown}
          aria-controls={listId}
          aria-autocomplete="list"
          aria-activedescendant={active ?? undefined}
          placeholder={
            voice.listening
              ? voiceSearchTexts.listeningPlaceholder
              : t.fieldPlaceholder
          }
          maxLength={MAX_QUERY}
          autoComplete="off"
          spellCheck={false}
          value={state.query}
          onChange={(event) =>
            dispatch({ type: "type", query: event.target.value })
          }
          onFocus={() => {
            voice.onFieldFocus();
            setRecent(readRecent());
            dispatch({ type: "open" });
          }}
          onBlur={voice.onFieldBlur}
          onKeyDown={onKeyDown}
        />
        {state.query !== "" && (
          <button
            type="button"
            className={styles.clear}
            aria-label={t.clear}
            title={t.clear}
            onClick={() => {
              dispatch({ type: "clear" });
              inputRef.current?.focus();
            }}
          >
            <CloseIcon className={styles.clearIcon} />
          </button>
        )}
        <VoiceSearchButton
          supported={voice.supported}
          listening={voice.listening}
          onToggle={voice.toggle}
        />
        <button type="submit" className={styles.find}>
          {t.find}
        </button>
      </form>
      <VoiceSearchError text={voice.errorText} />
      {shown ? (
        <SuggestionsPanel
          query={state.query}
          active={state.active}
          listId={listId}
          optionId={optionId}
          recent={recent}
          optionsRef={optionsRef}
          onHover={(index) => dispatch({ type: "hover", index })}
          onChoose={choose}
          onRemoveRecent={(query) => setRecent(removeRecent(query))}
        />
      ) : (
        // The listbox the field controls exists even while the panel is closed.
        <ul id={listId} role="listbox" aria-label={t.suggestionsLabel} hidden />
      )}
    </div>
  );
}

type SuggestionsPanelProps = {
  query: string;
  active: number;
  listId: string;
  optionId: (index: number) => string;
  recent: readonly string[];
  optionsRef: RefObject<readonly SearchOption[]>;
  onHover: (index: number) => void;
  onChoose: (option: SearchOption) => void;
  onRemoveRecent: (query: string) => void;
};

/** Asks GET /api/search/suggest 200 ms after the last key; mounted only while it is open. */
function SuggestionsPanel({
  query,
  recent,
  optionsRef,
  ...view
}: SuggestionsPanelProps) {
  const typed = cleanQuery(query);
  const debounced = useDebouncedValue(typed, SUGGEST_DEBOUNCE_MS);
  const suggest = useQuery({
    queryKey: ["searchSuggest", debounced],
    queryFn: () => getSearchSuggestions(debounced),
    enabled: isSearchable(debounced),
    staleTime: 30_000,
    placeholderData: keepPreviousData,
  });
  const searchable = isSearchable(typed);
  const data = searchable ? suggest.data : undefined;
  const options = searchOptions(query, data, recent);
  // eslint-disable-next-line react-hooks/refs -- the keys read the rows that are on screen
  optionsRef.current = options;
  const status: SuggestionsStatus = !searchable
    ? "recent"
    : data === undefined
      ? "loading"
      : isEmpty(data)
        ? "empty"
        : "ready";
  return (
    <SuggestionsView
      {...view}
      query={query}
      options={options}
      status={status}
    />
  );
}

export type SuggestionsStatus = "recent" | "loading" | "empty" | "ready";

export type SuggestionsViewProps = Omit<
  SuggestionsPanelProps,
  "recent" | "optionsRef"
> & {
  options: readonly SearchOption[];
  status: SuggestionsStatus;
};

/** The panel's markup without hooks (the tests render it in node). */
export function SuggestionsView({
  query,
  active,
  listId,
  optionId,
  options,
  status,
  onHover,
  onChoose,
  onRemoveRecent,
}: SuggestionsViewProps) {
  const groups = groupOptions(options);
  return (
    <div className={styles.panel}>
      {status === "loading" && (
        <p className={styles.hint} role="status">
          {t.loading}
        </p>
      )}
      {status === "empty" && (
        <p className={styles.hint} role="status">
          {t.nothingFound}
        </p>
      )}
      <ul
        id={listId}
        role="listbox"
        aria-label={t.suggestionsLabel}
        className={styles.list}
      >
        {groups.map((group) => (
          <li
            key={group.key}
            role="none"
            className={styles.group}
            data-group={group.key}
          >
            {group.label !== null && (
              <p className={styles.groupTitle} aria-hidden="true">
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
                  aria-selected={index === active}
                  className={styles.option}
                  data-kind={option.kind}
                  // Keeps the focus in the field: the click still chooses.
                  onMouseDown={(event) => event.preventDefault()}
                  onMouseEnter={() => onHover(index)}
                  onClick={() => onChoose(option)}
                >
                  <OptionContent option={option} query={query} />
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
                      <CloseIcon className={styles.clearIcon} />
                    </button>
                  )}
                </li>
              ))}
            </ul>
          </li>
        ))}
      </ul>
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
    case "query":
      return (
        <span className={styles.text}>
          <SearchIcon className={styles.smallIcon} />{" "}
          <Completion text={option.query} query={query} />
        </span>
      );
    case "category":
      return <span className={styles.chip}>{option.label}</span>;
    case "brand":
      return (
        <span className={styles.chip}>
          {option.collection ?? option.label}
          {option.collection !== null && (
            <span className={styles.muted}> · {option.label}</span>
          )}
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
          <span className={styles.productName}>{option.card.name}</span>
          <span className={styles.muted}>{option.card.brandName}</span>
          <SalePrice
            card={option.card}
            tag="span"
            className={styles.price}
            showEnd={false}
          />
        </span>
      );
    case "all":
      return (
        <span className={styles.all}>
          {option.total === null ? t.showAll : t.allResults(option.total)}
        </span>
      );
  }
}

/** A completion: the typed part as is, the rest (what the suggestion adds) in bold. */
function Completion({ text, query }: { text: string; query: string }) {
  return (
    <>
      {highlight(text, query).map((segment, index) =>
        segment.match ? (
          <span key={index}>{segment.text}</span>
        ) : (
          <strong key={index} className={styles.completion}>
            {segment.text}
          </strong>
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

/** Rows under one heading (categories and brands share «Категорії і бренди»), with their index. */
function groupOptions(options: readonly SearchOption[]): Group[] {
  const groups: Group[] = [];
  options.forEach((option, index) => {
    const key =
      option.kind === "category" || option.kind === "brand"
        ? "chips"
        : option.kind;
    const last = groups[groups.length - 1];
    if (last !== undefined && last.key === key) {
      last.items.push({ option, index });
    } else {
      groups.push({
        key,
        label: groupLabel(option.kind),
        items: [{ option, index }],
      });
    }
  });
  return groups;
}
