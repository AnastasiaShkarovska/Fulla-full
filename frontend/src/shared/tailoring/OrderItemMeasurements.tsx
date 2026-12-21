import type { OrderItem } from "../../api/types";
import { tailoringTexts as t } from "../messages";
import { MEASUREMENTS, formatCm, measurementSummary } from "./measurements";
import styles from "./Tailoring.module.css";

/**
 * An order item «під мірки» (api.md §2.8). The brand's order: every measurement with its name,
 * the buyer's comment and the sewing days (`full`). The buyer's order: one short line.
 * Nothing for an ordinary size.
 */
export function OrderItemMeasurements({
  item,
  full = false,
}: {
  item: Pick<
    OrderItem,
    | "tailored"
    | "measurements"
    | "measurementComment"
    | "leadTimeMinDays"
    | "leadTimeMaxDays"
  >;
  full?: boolean;
}) {
  if (item.tailored !== true || item.measurements === undefined) return null;
  const days =
    item.leadTimeMinDays !== undefined && item.leadTimeMaxDays !== undefined
      ? t.orderLeadTime(item.leadTimeMinDays, item.leadTimeMaxDays)
      : null;
  if (!full) {
    return (
      <p className={styles.summary} data-order-measurements="">
        {measurementSummary(item.measurements)}
        {days !== null ? ` · ${days}` : ""}
      </p>
    );
  }
  return (
    <div className={styles.orderMeasurements} data-order-measurements="">
      <p className={styles.orderMeasurementsTitle}>{t.orderTitle}</p>
      <dl className={styles.orderList}>
        {MEASUREMENTS.filter(
          (m) => item.measurements?.[m.key] !== undefined,
        ).map((m) => (
          <div key={m.key}>
            <dt>{t.labels[m.key]}</dt>
            <dd>{`${formatCm(item.measurements?.[m.key] ?? 0)} ${t.cm}`}</dd>
          </div>
        ))}
      </dl>
      {item.measurementComment !== undefined && (
        <p className={styles.summary}>
          <strong>{t.orderComment}:</strong> {item.measurementComment}
        </p>
      )}
      {days !== null && <p className={styles.summary}>{days}</p>}
    </div>
  );
}
