import { InfoIcon } from "../icons";
import { purchaseNoteTexts } from "../messages.uk";
import styles from "./PurchaseNote.module.css";

interface PurchaseNoteProps {
  /** `full` on /account and /favorites; `short` by the brand-site button of the full card. */
  variant?: "full" | "short";
  /** `onDark`: over the dimmed page of the product modal (light text with a dark halo). */
  tone?: "muted" | "onDark";
  className?: string;
}

/**
 * A small, unobtrusive hint that FULLA doesn't sell: purchases happen on the brand's site
 * (INV-06). Small muted text with an «i» on the left, no frame and no fill. The icon is
 * aria-hidden; the text is read by screen readers.
 */
export function PurchaseNote({
  variant = "full",
  tone = "muted",
  className,
}: PurchaseNoteProps) {
  return (
    <p
      className={[styles.note, className].filter(Boolean).join(" ")}
      data-tone={tone}
    >
      <InfoIcon className={styles.icon} />
      <span>{purchaseNoteTexts[variant]}</span>
    </p>
  );
}
