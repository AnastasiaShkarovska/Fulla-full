/**
 * A countdown that can pause (the pointer over the «Повернути фільтри» toast, or the keyboard
 * focus in it) and go on with the time that was left. Plain code (no React), so it is tested
 * with fake timers.
 */
export interface Countdown {
  pause: () => void;
  resume: () => void;
  /** Stops for good (the toast is gone); `onDone` is never called after it. */
  cancel: () => void;
}

export function createCountdown(ms: number, onDone: () => void): Countdown {
  let left = ms;
  let startedAt = 0;
  let timer: ReturnType<typeof setTimeout> | null = null;
  let finished = false;

  function start() {
    if (finished || timer !== null) return;
    startedAt = Date.now();
    timer = setTimeout(() => {
      timer = null;
      finished = true;
      onDone();
    }, left);
  }

  start();
  return {
    pause() {
      if (timer === null) return;
      clearTimeout(timer);
      timer = null;
      left = Math.max(0, left - (Date.now() - startedAt));
    },
    resume: start,
    cancel() {
      finished = true;
      if (timer !== null) clearTimeout(timer);
      timer = null;
    },
  };
}
