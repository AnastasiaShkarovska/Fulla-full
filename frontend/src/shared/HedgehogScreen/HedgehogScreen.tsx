import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type KeyboardEvent as ReactKeyboardEvent,
} from "react";
import hedgehogAvatar from "../../assets/avatar/hedgehog-avatar.png";
import { hedgehogScreenTexts as t } from "../messages";
import styles from "./HedgehogScreen.module.css";

/**
 * The full-screen hedgehog over the whole site (the header too): a long load of the page's
 * main data or an error. It cannot be closed: no «×», Esc and a click beside it do nothing.
 *
 * - loading: a phrase that changes every HEDGEHOG_PHRASE_MS, «Зачекай секунду…», three sage
 *   dots; role="status", aria-live="polite", aria-busy="true";
 * - error / offline: the text and the cherry «Спробувати ще»; role="alertdialog",
 *   aria-modal="true", the focus on the button and kept there.
 */

/** A loading phrase stays this long. */
export const HEDGEHOG_PHRASE_MS = 2500;

export type HedgehogScreenKind = "loading" | "error" | "offline";

/** The next loading phrase, round and round. */
export function nextPhrase(index: number, count: number = t.phrases.length) {
  return (index + 1) % count;
}

/** Switches the phrase every `ms`; returns the function that stops it. */
export function startPhraseCycle(
  onIndex: (index: number) => void,
  ms: number = HEDGEHOG_PHRASE_MS,
): () => void {
  let index = 0;
  const timer = setInterval(() => {
    index = nextPhrase(index);
    onIndex(index);
  }, ms);
  return () => clearInterval(timer);
}

/**
 * Keys inside the error screen: Esc closes nothing (no way out but «Спробувати ще»); Tab and
 * Shift+Tab stay on the button, the screen's only control.
 */
export function hedgehogKeyDown(
  event: Pick<KeyboardEvent, "key" | "preventDefault">,
  button: Pick<HTMLElement, "focus"> | null,
): void {
  if (event.key === "Escape") {
    event.preventDefault();
    return;
  }
  if (event.key === "Tab") {
    event.preventDefault();
    button?.focus();
  }
}

/** The focus goes to «Спробувати ще» as soon as the error screen is on. */
export function focusOnMount(element: Pick<HTMLElement, "focus"> | null) {
  element?.focus();
}

/**
 * Watches the connection: `onOffline` when it drops, `onOnline` when it is back (the screen
 * asks again by itself then). Returns the function that stops watching.
 */
export function watchConnection(
  target: Pick<EventTarget, "addEventListener" | "removeEventListener">,
  onOnline: () => void,
  onOffline: () => void,
): () => void {
  target.addEventListener("online", onOnline);
  target.addEventListener("offline", onOffline);
  return () => {
    target.removeEventListener("online", onOnline);
    target.removeEventListener("offline", onOffline);
  };
}

interface ViewProps {
  kind: HedgehogScreenKind;
  /** The loading phrase shown (t.phrases). */
  phrase?: number;
  onRetry?: () => void;
  /** Error screens: the «Спробувати ще» button, for the focus trap. */
  buttonRef?: (element: HTMLButtonElement | null) => void;
  onKeyDown?: (event: ReactKeyboardEvent) => void;
}

/** The markup without hooks (the tests read it in node). Use HedgehogScreen. */
export function HedgehogScreenView({
  kind,
  phrase = 0,
  onRetry,
  buttonRef,
  onKeyDown,
}: ViewProps) {
  const image = (
    <img
      className={styles.hedgehog}
      src={hedgehogAvatar}
      alt=""
      aria-hidden="true"
      draggable={false}
    />
  );
  if (kind === "loading") {
    return (
      <div
        className={styles.screen}
        data-hedgehog-screen="loading"
        role="status"
        aria-live="polite"
        aria-busy="true"
      >
        {image}
        {/* key: a new element per phrase, so it fades in again (none with reduced motion). */}
        <p key={phrase} className={`${styles.title} ${styles.phrase}`}>
          {t.phrases[phrase % t.phrases.length]}
        </p>
        <p className={styles.text}>{t.loadingText}</p>
        <span className={styles.dots} aria-hidden="true">
          <span className={styles.dot} />
          <span className={styles.dot} />
          <span className={styles.dot} />
        </span>
      </div>
    );
  }
  const offline = kind === "offline";
  return (
    <div
      className={styles.screen}
      data-hedgehog-screen={kind}
      role="alertdialog"
      aria-modal="true"
      aria-labelledby="hedgehog-screen-title"
      aria-describedby="hedgehog-screen-text"
      onKeyDown={onKeyDown}
    >
      {image}
      <h2 id="hedgehog-screen-title" className={styles.title}>
        {offline ? t.offlineTitle : t.errorTitle}
      </h2>
      <p id="hedgehog-screen-text" className={styles.text}>
        {offline ? t.offlineText : t.errorText}
      </p>
      <button
        ref={buttonRef}
        type="button"
        className={styles.retry}
        onClick={onRetry}
      >
        {t.retry}
      </button>
    </div>
  );
}

/** While the screen is on, the page under it does not scroll. */
function useScrollLock() {
  useEffect(() => {
    const { style } = document.documentElement;
    const before = style.overflow;
    style.overflow = "hidden";
    return () => {
      style.overflow = before;
    };
  }, []);
}

/**
 * The screen itself. `kind="error"` turns into the offline variant while the browser has no
 * connection (navigator.onLine, the offline event) and asks again by itself (onRetry) when
 * the connection is back.
 */
export function HedgehogScreen({
  kind,
  onRetry,
}: {
  kind: "loading" | "error";
  onRetry?: () => void;
}) {
  useScrollLock();
  const [phrase, setPhrase] = useState(0);
  const [offline, setOffline] = useState(
    () => typeof navigator !== "undefined" && navigator.onLine === false,
  );
  const button = useRef<HTMLButtonElement | null>(null);
  // Stable, so the focus moves to the button once, when it appears.
  const buttonRef = useCallback((element: HTMLButtonElement | null) => {
    button.current = element;
    focusOnMount(element);
  }, []);
  const retry = useRef(onRetry);
  useEffect(() => {
    retry.current = onRetry;
  }, [onRetry]);

  useEffect(() => {
    if (kind !== "loading") return;
    return startPhraseCycle(setPhrase);
  }, [kind]);

  useEffect(() => {
    if (kind !== "error") return;
    return watchConnection(
      window,
      () => {
        setOffline(false);
        retry.current?.();
      },
      () => setOffline(true),
    );
  }, [kind]);

  return (
    <HedgehogScreenView
      kind={kind === "loading" ? "loading" : offline ? "offline" : "error"}
      phrase={phrase}
      onRetry={onRetry}
      buttonRef={buttonRef}
      onKeyDown={(event) => hedgehogKeyDown(event, button.current)}
    />
  );
}
