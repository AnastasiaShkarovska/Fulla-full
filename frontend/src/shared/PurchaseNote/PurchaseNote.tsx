import { InfoIcon } from "../icons";
import { purchaseNoteTexts } from "../messages.uk";
import styles from "./PurchaseNote.module.css";

interface PurchaseNoteProps {
  className?: string;
}

/**
 * A small, unobtrusive hint that FULLA doesn't sell: purchases happen on the brand's site
 * (INV-06), on /account and /favorites. Not under the product modal: the card's back has
 * «Перейти на сайт бренду». Small muted text with an «i» on the left, no frame and no fill. The icon is
 * aria-hidden; the text is read by screen readers.
 */
export function PurchaseNote({ className }: PurchaseNoteProps) {
  return (
    <p className={[styles.note, className].filter(Boolean).join(" ")}>
      <InfoIcon className={styles.icon} />
      <span>{purchaseNoteTexts.full}</span>
    </p>
  );
}
