import { useId, useState } from "react";
import type { Discount, Quote } from "../../api/types";
import { discountTexts as t, errorText } from "../messages";
import { formatPrice } from "../price";
import { QrIcon } from "../icons";
import styles from "./Discounts.module.css";
import { ScanDialog } from "./ScanDialog";

/** The text of one discount line: «Щасливий свайп −10%», «Промокод FULLA10 −10%», «FULLA+ −5%», «Бонуси». */
export function discountLabel(discount: Discount): string {
  switch (discount.kind) {
    case "LUCKY":
      return t.lucky(discount.percent ?? 10);
    case "PROMO":
      return t.promo(discount.code ?? "", discount.percent);
    case "PLUS":
      return t.plus(discount.percent ?? 5);
    case "BONUS":
      return t.bonus;
  }
}

/**
 * The server's breakdown: the items' sum, then each discount as its own green line, in the
 * server's order. The total is the caller's (its own row). `only` picks the kinds shown (the
 * cart shows «Щасливий свайп» only); `showItems` off leaves out the items' line.
 */
export function DiscountLines({
  quote,
  only,
  showItems = true,
}: {
  quote: Pick<Quote, "itemsUah" | "discounts">;
  only?: readonly Discount["kind"][];
  showItems?: boolean;
}) {
  const discounts = quote.discounts.filter(
    (d) => d.amountUah > 0 && (only === undefined || only.includes(d.kind)),
  );
  if (!showItems && discounts.length === 0) return null;
  return (
    <div className={styles.lines} data-discount-lines="">
      {showItems && (
        <p className={styles.line}>
          <span>{t.itemsSum}</span>
          <span>{formatPrice(quote.itemsUah)}</span>
        </p>
      )}
      {discounts.map((discount) => (
        <p
          key={`${discount.kind}-${discount.code ?? ""}`}
          className={`${styles.line} ${styles.discount}`}
          data-discount={discount.kind}
        >
          <span>{discountLabel(discount)}</span>
          <span>{t.minus(formatPrice(discount.amountUah))}</span>
        </p>
      ))}
    </div>
  );
}

/**
 * «Промокод» + «Застосувати»; once applied, a chip of the code with «×». With `onScanned`, also
 * «Сканувати»: the camera reads a QR code of a promo code, which is put in and applied at once.
 */
export function PromoField({
  value,
  onChange,
  applied,
  onApply,
  onRemove,
  error,
  applying = false,
  onScanned,
}: {
  value: string;
  onChange: (value: string) => void;
  /** The applied code (UPPER case), or null. */
  applied: string | null;
  onApply: () => void;
  onRemove: () => void;
  /** The error envelope's code of the last «Застосувати». */
  error: string | null;
  applying?: boolean;
  /** A code read by «Сканувати»: put it in the field and apply it. None = no scanner. */
  onScanned?: (code: string) => void;
}) {
  const id = useId();
  const [scanning, setScanning] = useState(false);
  const errorId = `${id}-error`;
  if (applied !== null) {
    return (
      <div className={styles.promo}>
        <span className={styles.promoLabel}>{t.promoLabel}</span>
        <span className={styles.chip} data-promo-chip="">
          {applied}
          <button
            type="button"
            className={styles.chipRemove}
            aria-label={t.promoRemove(applied)}
            title={t.promoRemove(applied)}
            onClick={onRemove}
          >
            ×
          </button>
        </span>
      </div>
    );
  }
  return (
    <form
      className={styles.promo}
      onSubmit={(event) => {
        event.preventDefault();
        if (value.trim() !== "") onApply();
      }}
    >
      <label htmlFor={id} className={styles.promoLabel}>
        {t.promoLabel}
      </label>
      <div className={styles.promoRow}>
        <input
          id={id}
          className={styles.promoInput}
          value={value}
          autoComplete="off"
          autoCapitalize="characters"
          aria-invalid={error !== null}
          aria-describedby={error !== null ? errorId : undefined}
          onChange={(event) => onChange(event.target.value)}
        />
        <button
          type="submit"
          className={styles.promoApply}
          disabled={applying || value.trim() === ""}
        >
          {applying ? t.promoApplying : t.promoApply}
        </button>
        {onScanned !== undefined && (
          <button
            type="button"
            className={styles.promoScan}
            aria-label={t.promoScanLabel}
            title={t.promoScanLabel}
            disabled={applying}
            onClick={() => setScanning(true)}
          >
            <QrIcon className={styles.promoScanIcon} />
          </button>
        )}
      </div>
      {scanning && onScanned !== undefined && (
        <ScanDialog
          onCode={(code) => {
            setScanning(false);
            onScanned(code);
          }}
          onClose={() => setScanning(false)}
        />
      )}
      {error !== null && (
        <p id={errorId} className={styles.error} role="alert">
          {errorText(error)}
        </p>
      )}
    </form>
  );
}

/** «Списати бонуси (доступно N грн)»: only for a buyer whose balance is > 0. */
export function BonusToggle({
  bonuses,
  on,
  onToggle,
}: {
  bonuses: Quote["bonuses"];
  on: boolean;
  onToggle: (on: boolean) => void;
}) {
  if (bonuses === undefined || bonuses.balanceUah <= 0) return null;
  return (
    <label className={styles.bonus}>
      <input
        type="checkbox"
        checked={on}
        onChange={(event) => onToggle(event.target.checked)}
      />
      <span>{t.useBonuses(bonuses.maxUah)}</span>
    </label>
  );
}
