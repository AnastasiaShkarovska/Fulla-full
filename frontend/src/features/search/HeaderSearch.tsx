import { useState, type FormEvent, type KeyboardEvent } from "react";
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

/**
 * The search field on the black header (ADR-0025), left of the logo above «Категорії |
 * Фільтри»: the buyer types right there; Enter or the magnifier opens /search?q=… . ✕ and Esc
 * clear it.
 */
export function HeaderSearch({ className }: { className?: string }) {
  const { pathname, search } = useLocation();
  const navigate = useNavigate();
  const urlQuery = shownQuery(pathname, search);
  const [value, setValue] = useState(urlQuery);
  // A new URL (another query, another page) puts its query in the field.
  const [seen, setSeen] = useState(urlQuery);
  if (seen !== urlQuery) {
    setSeen(urlQuery);
    setValue(urlQuery);
  }

  function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const target = headerSearchTarget(value);
    if (target !== null) void navigate(target);
  }

  function onKeyDown(event: KeyboardEvent<HTMLInputElement>) {
    if (event.key !== "Escape" || value === "") return;
    // Clears the field only; it does not also fold the expanded header.
    event.preventDefault();
    event.stopPropagation();
    setValue("");
  }

  return (
    <form
      role="search"
      className={`${styles.search} ${className ?? ""}`}
      onSubmit={onSubmit}
    >
      <button
        type="submit"
        className={styles.submit}
        aria-label={t.submit}
        title={t.submit}
      >
        <SearchIcon className={styles.icon} />
      </button>
      <input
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
          onClick={() => setValue("")}
        >
          <CloseIcon className={styles.clearIcon} />
        </button>
      )}
    </form>
  );
}
