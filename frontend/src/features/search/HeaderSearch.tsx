import {
  useRef,
  useState,
  type FormEvent,
  type KeyboardEvent,
  type MouseEvent,
} from "react";
import { useLocation, useNavigate } from "react-router";
import { CloseIcon, SearchIcon } from "../../shared/icons";
import { searchTexts as t } from "../../shared/messages.uk";
import { cleanQuery, MAX_QUERY, searchUrl } from "./searchParams";
import styles from "./HeaderSearch.module.css";

/** Where Enter (or the magnifier) leads: /search?q=…; null for an empty query (nothing happens). */
export function headerSearchTarget(raw: string): string | null {
  return cleanQuery(raw) === "" ? null : searchUrl(raw);
}

/** The query the field shows: the current one on /search, empty elsewhere. */
export function shownQuery(pathname: string, search: string): string {
  if (pathname !== "/search") return "";
  return new URLSearchParams(search).get("q") ?? "";
}

/** What a key in the field does: Esc clears a filled field; every other key types as usual. */
export function headerSearchKey(
  value: string,
  key: string,
): { value: string; handled: boolean } {
  if (key === "Escape" && value !== "") return { value: "", handled: true };
  return { value, handled: false };
}

/**
 * The search field on the black header (ADR-0025), left of the logo above «Категорії |
 * Фільтри»: the buyer types right there; Enter opens /search?q=… . A click on the magnifier or
 * anywhere on the field puts the cursor in it (the magnifier searches when there is text).
 * ✕ and Esc clear it.
 */
export function HeaderSearch({ className }: { className?: string }) {
  const { pathname, search } = useLocation();
  const navigate = useNavigate();
  const inputRef = useRef<HTMLInputElement>(null);
  const urlQuery = shownQuery(pathname, search);
  const [value, setValue] = useState(urlQuery);
  // A new URL (another query, another page) puts its query in the field.
  const [seen, setSeen] = useState(urlQuery);
  if (seen !== urlQuery) {
    setSeen(urlQuery);
    setValue(urlQuery);
  }

  function go() {
    const target = headerSearchTarget(value);
    if (target !== null) void navigate(target);
  }

  function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    go();
  }

  function onKeyDown(event: KeyboardEvent<HTMLInputElement>) {
    const next = headerSearchKey(value, event.key);
    if (!next.handled) return;
    // Clears the field only; it does not also fold the expanded header.
    event.preventDefault();
    event.stopPropagation();
    setValue(next.value);
  }

  // A click anywhere on the field (outside the input and ✕) puts the cursor in it.
  function onFieldClick(event: MouseEvent<HTMLFormElement>) {
    const target = event.target as Element;
    if (target.closest("input, button") === null) inputRef.current?.focus();
  }

  return (
    <form
      role="search"
      className={`${styles.search} ${className ?? ""}`}
      onSubmit={onSubmit}
      onClick={onFieldClick}
    >
      <button
        type="button"
        className={styles.submit}
        aria-label={t.submit}
        title={t.submit}
        onClick={() => {
          inputRef.current?.focus();
          go();
        }}
      >
        <SearchIcon className={styles.icon} />
      </button>
      <input
        ref={inputRef}
        className={styles.input}
        type="search"
        enterKeyHint="search"
        aria-label={t.fieldLabel}
        placeholder={t.fieldPlaceholder}
        maxLength={MAX_QUERY}
        autoComplete="off"
        spellCheck={false}
        value={value}
        onChange={(event) => setValue(event.target.value)}
        onKeyDown={onKeyDown}
      />
      {value !== "" && (
        <button
          type="button"
          className={styles.clear}
          aria-label={t.clear}
          title={t.clear}
          onClick={() => {
            setValue("");
            inputRef.current?.focus();
          }}
        >
          <CloseIcon className={styles.clearIcon} />
        </button>
      )}
    </form>
  );
}
