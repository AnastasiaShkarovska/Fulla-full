import { discountTexts as t } from "../../shared/messages";
import type { PriceDropInfo } from "../../shared/priceDrops";
import styles from "./PriceDrops.module.css";

/**
 * «Подешевшало: 3 речі» at the top of «Вподобане»: a toggle that shows only the products that
 * got cheaper since the like (pressed) or all of them. Nothing while none did.
 */
export function PriceDropToggle({
  count,
  on,
  onToggle,
}: {
  count: number;
  on: boolean;
  onToggle: () => void;
}) {
  if (count === 0) return null;
  return (
    <button
      type="button"
      className={styles.toggle}
      aria-pressed={on}
      title={t.droppedFilterLabel}
      data-price-drop-toggle=""
      onClick={onToggle}
    >
      {t.droppedCount(count)}
    </button>
  );
}

/** «Подешевшало на 300 грн» under a tile of «Вподобане» (outside the shared card). */
export function PriceDropNote({ drop }: { drop: PriceDropInfo | undefined }) {
  if (drop === undefined) return null;
  return (
    <p className={styles.note} data-price-drop="">
      {t.droppedBy(drop.dropUah)}
    </p>
  );
}
