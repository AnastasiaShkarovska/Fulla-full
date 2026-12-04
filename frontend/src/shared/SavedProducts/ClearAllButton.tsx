import { useEffect, useState } from "react";
import { favoritesTexts as t } from "../messages.uk";
import styles from "./SavedProducts.module.css";

/** How long «Точно очистити?» waits for the second press. */
export const CLEAR_CONFIRM_MS = 4000;

/**
 * Two presses without a dialog: the first asks («Точно очистити?»), a second one within
 * `ms` confirms and calls the `onConfirm` given to it; without it the question goes away by
 * itself. No React, so the tests drive it with fake timers.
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
  return {
    press(onConfirm: () => void) {
      clearTimeout(timer);
      if (confirming) {
        set(false);
        onConfirm();
        return;
      }
      set(true);
      timer = setTimeout(() => set(false), ms);
    },
    dispose() {
      clearTimeout(timer);
    },
  };
}

interface ClearAllButtonViewProps {
  confirming: boolean;
  onPress: () => void;
}

/** Hook-free markup (the tests render it in node). */
export function ClearAllButtonView({
  confirming,
  onPress,
}: ClearAllButtonViewProps) {
  return (
    <button
      type="button"
      className={styles.clearAll}
      data-confirming={confirming || undefined}
      onClick={onPress}
    >
      {confirming ? t.clearAllConfirm : t.clearAll}
    </button>
  );
}

/** «Очистити все» of «Вподобане»: the second press within 4 s calls `onClear`. */
export function ClearAllButton({ onClear }: { onClear: () => void }) {
  const [confirming, setConfirming] = useState(false);
  const [confirm] = useState(() => createTwoStepConfirm(setConfirming));
  useEffect(() => () => confirm.dispose(), [confirm]);
  return (
    <ClearAllButtonView
      confirming={confirming}
      onPress={() => confirm.press(onClear)}
    />
  );
}
