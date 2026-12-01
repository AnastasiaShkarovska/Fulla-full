import { useEffect, useState } from "react";

/** The search box asks for suggestions this long after the last key. */
export const SUGGEST_DEBOUNCE_MS = 250;

/**
 * Calls `onSettle` with the last value pushed, once no new value came for `delayMs`; every
 * push restarts the wait. Plain timers, so the tests drive it with fake time.
 */
export function createDebouncer<T>(
  delayMs: number,
  onSettle: (value: T) => void,
) {
  let timer: ReturnType<typeof setTimeout> | undefined;
  return {
    push(value: T) {
      if (timer !== undefined) clearTimeout(timer);
      timer = setTimeout(() => {
        timer = undefined;
        onSettle(value);
      }, delayMs);
    },
    cancel() {
      if (timer !== undefined) clearTimeout(timer);
      timer = undefined;
    },
  };
}

/** `value`, but only once it has not changed for `delayMs`. */
export function useDebouncedValue<T>(value: T, delayMs: number): T {
  const [debounced, setDebounced] = useState(value);
  useEffect(() => {
    const debouncer = createDebouncer<T>(delayMs, setDebounced);
    debouncer.push(value);
    return () => debouncer.cancel();
  }, [value, delayMs]);
  return debounced;
}
