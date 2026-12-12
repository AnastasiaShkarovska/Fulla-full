import { useId } from "react";
import { ChevronDownIcon } from "../icons";
import { discountTexts, sortTexts as t } from "../messages";
import { SORTS, type ResultsSort } from "../productSort";
import styles from "./SortSelect.module.css";

interface SortSelectProps {
  /** null = no order chosen (only with `noneLabel`). */
  value: ResultsSort | null;
  /** Gets only values of `sorts` (a method: a catalogue handler of ProductSort fits). */
  onChange(sort: ResultsSort | null): void;
  /** The orders offered; the catalogue's three by default (the search adds «Найбільша знижка»). */
  sorts?: readonly ResultsSort[];
  /**
   * The first choice «no order» (a random order): «Без сортування» in the catalogue, «Сортування»
   * in the search (a placeholder: the visible label then hides, see below).
   */
  noneLabel?: string;
  /**
   * "stacked": «Сортування» above a field as wide as its column (the filter panel);
   * "inline": the label left of the field (the search's toolbar over the grid).
   */
  layout?: "stacked" | "inline";
}

/**
 * «Сортування»: one native <select> for the filter panel and the search's toolbar, so both
 * show and set the same ?sort=. Native on purpose: the keyboard works as everywhere, and on a
 * phone it opens the system's own picker (ADR-0002). The label is tied to the field (htmlFor).
 */
export function SortSelect({
  value,
  onChange,
  noneLabel,
  sorts = SORTS,
  layout = "stacked",
}: SortSelectProps) {
  const id = useId();
  // The empty choice may itself read «Сортування» (the search): then the field already says it,
  // and the label beside or above it stays for screen readers only, so it isn't said twice.
  const labelRepeated = value === null && noneLabel === t.label;
  return (
    <div className={styles[layout]}>
      <label
        htmlFor={id}
        className={labelRepeated ? styles.visuallyHidden : styles.label}
      >
        {t.label}
      </label>
      <div className={styles.box}>
        <select
          id={id}
          className={styles.select}
          value={value ?? ""}
          onChange={(event) =>
            onChange(
              event.target.value === ""
                ? null
                : (event.target.value as ResultsSort),
            )
          }
        >
          {noneLabel !== undefined && <option value="">{noneLabel}</option>}
          {sorts.map((sort) => (
            <option key={sort} value={sort}>
              {sort === "discount"
                ? discountTexts.sortDiscount
                : t.options[sort]}
            </option>
          ))}
        </select>
        <ChevronDownIcon className={styles.arrow} />
      </div>
    </div>
  );
}
