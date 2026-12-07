import {
  useEffect,
  useId,
  useState,
  type KeyboardEvent,
  type ReactNode,
} from "react";
import styles from "../cart/shop.module.css";
import { checkoutTexts as t } from "../messages.uk";
import {
  comboboxKey,
  splitMatch,
  type ComboboxOption,
  type ComboboxState,
} from "./comboboxKeys";
import css from "./Combobox.module.css";

/** What the list is busy with: the options, a request on its way, or a failed one. */
export type ComboboxStatus = "ready" | "loading" | "error";

export interface ComboboxProps {
  label: string;
  /** The text in the field. */
  value: string;
  /** No words like city / address: Chrome's autofill keys on them (with autoComplete="off"). */
  name: string;
  placeholder?: string;
  /** The text under the field (already in Ukrainian). */
  error?: string;
  options: readonly ComboboxOption[];
  /** Above the options, e.g. «Популярні міста». */
  heading?: string;
  status: ComboboxStatus;
  /** The part of the labels to show in bold. */
  query: string;
  /** Under the options, e.g. the note about the test data. */
  footer?: string;
  onInputChange: (text: string) => void;
  onPick: (option: ComboboxOption) => void;
  onRetry: () => void;
  /** The list opens (e.g. to ask for the popular cities only then). */
  onOpen?: () => void;
}

/**
 * A text field with our own list under it (the ARIA combobox pattern): a focus or click opens
 * the list at once, typing filters it, ↑ / ↓ / Enter / Esc / Tab work, a click outside closes
 * it. The browser's own autofill is off on it.
 */
export function Combobox(props: ComboboxProps) {
  const id = useId();
  const [state, setState] = useState<ComboboxState>({
    open: false,
    active: -1,
  });
  const active = state.active < props.options.length ? state.active : -1;
  const listId = `${id}-list`;

  // A list opened near the bottom of the screen scrolls the page just enough to be seen.
  useEffect(() => {
    if (!state.open || typeof document === "undefined") return;
    const popup = document.getElementById(`${id}-popup`);
    if (popup === null) return;
    const bottom = popup.getBoundingClientRect().bottom;
    if (bottom > window.innerHeight) {
      window.scrollBy({ top: bottom - window.innerHeight + 16 });
    }
  }, [state.open, props.options.length, props.status, id]);

  // The highlighted option stays in the scrolled list.
  useEffect(() => {
    if (!state.open || active < 0 || typeof document === "undefined") return;
    document
      .getElementById(`${listId}-${active}`)
      ?.scrollIntoView({ block: "nearest" });
  }, [state.open, active, listId]);

  const pick = (index: number) => {
    const option = props.options[index];
    setState({ open: false, active: -1 });
    if (option !== undefined) props.onPick(option);
  };

  return (
    <ComboboxView
      {...props}
      id={id}
      open={state.open}
      active={active}
      onOpen={() => {
        if (!state.open) props.onOpen?.();
        setState((current) =>
          current.open ? current : { open: true, active: -1 },
        );
      }}
      onClose={() => setState({ open: false, active: -1 })}
      onType={(text) => {
        if (!state.open) props.onOpen?.();
        setState({ open: true, active: -1 });
        props.onInputChange(text);
      }}
      onKey={(event) => {
        const result = comboboxKey(
          { open: state.open, active },
          event.key,
          props.options.length,
        );
        if (result.preventDefault) event.preventDefault();
        setState(result.state);
        if (result.pick !== undefined) pick(result.pick);
      }}
      onChoose={pick}
      onHover={(index) => setState({ open: true, active: index })}
    />
  );
}

/** Hook-free markup of the combobox (rendered by the tests without a DOM). */
export function ComboboxView({
  id,
  label,
  value,
  name,
  placeholder,
  error,
  options,
  heading,
  status,
  query,
  footer,
  open,
  active,
  onOpen,
  onClose,
  onType,
  onKey,
  onChoose,
  onHover,
  onRetry,
}: Omit<ComboboxProps, "onInputChange" | "onPick" | "onOpen"> & {
  id: string;
  open: boolean;
  active: number;
  onOpen: () => void;
  onClose: () => void;
  onType: (text: string) => void;
  onKey: (event: KeyboardEvent<HTMLInputElement>) => void;
  onChoose: (index: number) => void;
  onHover: (index: number) => void;
}) {
  const listId = `${id}-list`;
  const errorId = `${id}-error`;
  let message: ReactNode = null;
  if (status === "loading") {
    message = (
      <p className={css.message} role="status">
        {t.searching}
      </p>
    );
  } else if (status === "error") {
    message = (
      <div className={css.message}>
        <p className={css.problem}>{t.listFailed}</p>
        <button type="button" className={styles.textButton} onClick={onRetry}>
          {t.retry}
        </button>
      </div>
    );
  } else if (options.length === 0) {
    message = (
      <p className={css.message} role="status">
        {t.nothingFound}
      </p>
    );
  }
  return (
    <div className={styles.field}>
      <label htmlFor={id} className={styles.label}>
        {label}
      </label>
      <div className={css.anchor}>
        <input
          id={id}
          name={name}
          className={`${styles.input} ${css.input}`}
          type="text"
          role="combobox"
          autoComplete="off"
          autoCorrect="off"
          spellCheck={false}
          aria-autocomplete="list"
          aria-expanded={open}
          aria-controls={listId}
          aria-activedescendant={
            open && active >= 0 ? `${listId}-${active}` : undefined
          }
          aria-invalid={error !== undefined}
          aria-describedby={error !== undefined ? errorId : undefined}
          placeholder={placeholder}
          value={value}
          onFocus={onOpen}
          onClick={onOpen}
          onBlur={onClose}
          onKeyDown={onKey}
          onChange={(event) => onType(event.target.value)}
        />
        {/* A press inside the list keeps the focus in the field: the field's blur = a click
          outside, and a click on an option still lands. */}
        <div
          id={`${id}-popup`}
          className={css.popup}
          hidden={!open}
          onMouseDown={(event) => event.preventDefault()}
        >
          {heading !== undefined &&
            status === "ready" &&
            options.length > 0 && (
              <p className={css.heading} aria-hidden="true">
                {heading}
              </p>
            )}
          <ul
            id={listId}
            className={css.list}
            role="listbox"
            aria-label={heading ?? label}
          >
            {status === "ready" &&
              options.map((option, index) => {
                const part = splitMatch(option.label, query);
                return (
                  <li
                    key={option.key}
                    id={`${listId}-${index}`}
                    className={css.option}
                    role="option"
                    aria-selected={index === active}
                    onClick={() => onChoose(index)}
                    onMouseMove={() => {
                      if (index !== active) onHover(index);
                    }}
                  >
                    <span className={css.optionLabel}>
                      {part.before}
                      {part.match !== "" && <strong>{part.match}</strong>}
                      {part.after}
                    </span>
                    {option.meta !== undefined && option.meta !== "" && (
                      <span className={css.optionMeta}>{option.meta}</span>
                    )}
                  </li>
                );
              })}
          </ul>
          {message}
          {footer !== undefined && <p className={css.footer}>{footer}</p>}
        </div>
      </div>
      {error !== undefined && (
        <p id={errorId} className={styles.fieldError}>
          {error}
        </p>
      )}
    </div>
  );
}
