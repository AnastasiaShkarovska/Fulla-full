import styles from "./CatalogPage.module.css";

/**
 * «Повернути фільтри: …» on a page opened without filters while some are remembered. Quiet
 * text button: one click applies them; nothing is applied without it.
 */
export function RestoreFiltersButton({
  label,
  onRestore,
}: {
  label: string;
  onRestore: () => void;
}) {
  return (
    <button type="button" className={styles.restoreButton} onClick={onRestore}>
      {label}
    </button>
  );
}
