import { useEffect, useState } from "react";
import { favoritesTexts as t } from "../messages.uk";
// The two presses (shared with the cart's ✕).
import { createTwoStepConfirm } from "../twoStepConfirm";
import styles from "./SavedProducts.module.css";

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
