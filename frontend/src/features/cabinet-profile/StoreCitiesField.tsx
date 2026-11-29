import { useId, useState, type KeyboardEvent } from "react";
import { cityByKey } from "../../shared/cities";
import { CloseIcon } from "../../shared/icons";
import { storeCitiesTexts as t } from "../../shared/messages.uk";
import styles from "./BrandProfilePage.module.css";
import {
  STORE_CITIES_MAX,
  storeCitySuggestions,
  withCity,
  withoutCity,
  type CitySuggestion,
} from "./storeCities";

interface StoreCitiesFieldProps {
  value: readonly string[];
  onChange: (keys: string[]) => void;
  /** The server's error under the field. */
  error?: string;
}

/**
 * «Міста, де є ваші магазини або шоуруми» (data-model.md §2.7): a search field (combobox) that
 * suggests «Львів, Львівська область», the chosen cities as pills with ✕. None = «Лише онлайн».
 */
export function StoreCitiesField({
  value,
  onChange,
  error,
}: StoreCitiesFieldProps) {
  const id = useId();
  const [query, setQuery] = useState("");
  const [active, setActive] = useState(0);
  const suggestions = storeCitySuggestions(query, value);
  const full = value.length >= STORE_CITIES_MAX;

  function add(suggestion: CitySuggestion) {
    onChange(withCity(value, suggestion.key));
    setQuery("");
    setActive(0);
  }

  function onKeyDown(event: KeyboardEvent<HTMLInputElement>) {
    if (event.key === "ArrowDown" && suggestions.length > 0) {
      event.preventDefault();
      setActive((index) => Math.min(index + 1, suggestions.length - 1));
    } else if (event.key === "ArrowUp" && suggestions.length > 0) {
      event.preventDefault();
      setActive((index) => Math.max(index - 1, 0));
    } else if (event.key === "Enter") {
      // Never submits the profile form from here.
      event.preventDefault();
      const suggestion = suggestions[active];
      if (suggestion !== undefined) add(suggestion);
    } else if (event.key === "Escape" && query !== "") {
      event.preventDefault();
      setQuery("");
    } else if (event.key === "Backspace" && query === "" && value.length > 0) {
      onChange(value.slice(0, -1));
    }
  }

  return (
    <StoreCitiesFieldView
      id={id}
      value={value}
      query={query}
      suggestions={suggestions}
      active={active}
      full={full}
      error={error}
      onQuery={(text) => {
        setQuery(text);
        setActive(0);
      }}
      onKeyDown={onKeyDown}
      onAdd={add}
      onRemove={(key) => onChange(withoutCity(value, key))}
    />
  );
}

interface ViewProps {
  id: string;
  value: readonly string[];
  query: string;
  suggestions: readonly CitySuggestion[];
  active: number;
  full: boolean;
  error?: string;
  onQuery: (text: string) => void;
  onKeyDown?: (event: KeyboardEvent<HTMLInputElement>) => void;
  onAdd: (suggestion: CitySuggestion) => void;
  onRemove: (key: string) => void;
}

/** Hook-free markup of the field (rendered by the tests without a DOM). */
export function StoreCitiesFieldView({
  id,
  value,
  query,
  suggestions,
  active,
  full,
  error,
  onQuery,
  onKeyDown,
  onAdd,
  onRemove,
}: ViewProps) {
  const listId = `${id}-list`;
  const open = suggestions.length > 0;
  const describedBy = [`${id}-hint`, error ? `${id}-error` : ""]
    .filter(Boolean)
    .join(" ");
  return (
    <div className={styles.storeCities}>
      <label htmlFor={`${id}-input`}>{t.label}</label>
      {value.length > 0 ? (
        <ul className={styles.cityPills} aria-label={t.chosen}>
          {value.map((key) => {
            const name = cityByKey(key)?.name ?? key;
            return (
              <li key={key}>
                <button
                  type="button"
                  className={styles.cityPill}
                  aria-label={t.remove(name)}
                  onClick={() => onRemove(key)}
                >
                  {name}
                  <CloseIcon aria-hidden="true" />
                </button>
              </li>
            );
          })}
        </ul>
      ) : (
        <p className={styles.onlineOnly}>{t.onlineOnly}</p>
      )}
      <div className={styles.citySearch}>
        <input
          id={`${id}-input`}
          type="text"
          role="combobox"
          autoComplete="off"
          placeholder={t.placeholder}
          aria-expanded={open}
          aria-controls={listId}
          aria-autocomplete="list"
          aria-activedescendant={open ? `${id}-option-${active}` : undefined}
          aria-invalid={error ? true : undefined}
          aria-describedby={describedBy}
          disabled={full}
          value={query}
          onChange={(event) => onQuery(event.target.value)}
          onKeyDown={onKeyDown}
        />
        {open && (
          <ul id={listId} role="listbox" className={styles.citySuggestions}>
            {suggestions.map((suggestion, index) => (
              <li
                key={suggestion.key}
                id={`${id}-option-${index}`}
                role="option"
                aria-selected={index === active}
                className={
                  index === active
                    ? styles.citySuggestionActive
                    : styles.citySuggestion
                }
                // mousedown keeps the focus in the field
                onMouseDown={(event) => {
                  event.preventDefault();
                  onAdd(suggestion);
                }}
              >
                {suggestion.label}
              </li>
            ))}
          </ul>
        )}
      </div>
      <p id={`${id}-hint`} className={styles.cityHint}>
        {full ? t.full(STORE_CITIES_MAX) : t.hint}
      </p>
      {error && (
        <p id={`${id}-error`} role="alert">
          {error}
        </p>
      )}
    </div>
  );
}
