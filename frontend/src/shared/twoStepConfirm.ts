/** How long «Точно очистити?» / «Точно видалити?» waits for the second press. */
export const CLEAR_CONFIRM_MS = 4000;

/**
 * Two presses without a dialog («Очистити все» of «Вподобане», ✕ of a cart line): the first
 * asks («Точно …?»), a second one within `ms` confirms and calls the `onConfirm` given to it;
 * without it the question goes away by itself. `ask` only asks (a second `ask` does not
 * confirm), `cancel` drops the question at once (Esc). No React, so the tests drive it with
 * fake timers.
 */
export function createTwoStepConfirm(
  onChange: (confirming: boolean) => void,
  ms = CLEAR_CONFIRM_MS,
) {
  let confirming = false;
  let timer: ReturnType<typeof setTimeout> | undefined;
  const set = (value: boolean) => {
    confirming = value;
    onChange(value);
  };
  const ask = () => {
    clearTimeout(timer);
    set(true);
    timer = setTimeout(() => set(false), ms);
  };
  return {
    press(onConfirm: () => void) {
      if (confirming) {
        clearTimeout(timer);
        set(false);
        onConfirm();
        return;
      }
      ask();
    },
    ask,
    cancel() {
      clearTimeout(timer);
      if (confirming) set(false);
    },
    dispose() {
      clearTimeout(timer);
    },
  };
}
