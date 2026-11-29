import { PinIcon } from "./icons";
import styles from "./StoreBadge.module.css";

/**
 * «Магазин у Львові»: a small line with a pin under the brand (catalogue tile, card front). Never
 * over the photo or the sizes. Nothing when `label` is null.
 */
export function StoreBadge({ label }: { label: string | null | undefined }) {
  if (label === null || label === undefined) return null;
  return (
    <p className={styles.badge}>
      <PinIcon className={styles.icon} aria-hidden="true" />
      <span>{label}</span>
    </p>
  );
}
