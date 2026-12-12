import { Link } from "react-router";
import type { BonusAccount, BonusEntry } from "../../api/types";
import { useBonuses } from "../../shared/bonuses";
import { discountTexts as d, infoTexts as t } from "../../shared/messages";
import styles from "./InfoPage.module.css";
import { APP_LOCALE } from "../../shared/locale";

/** What /info/bonuses shows: the rules for a guest, the account for a buyer. */
export type BonusesState =
  | { kind: "guest" }
  | { kind: "loading" }
  | { kind: "error" }
  | { kind: "buyer"; account: BonusAccount };

const kyivDate = new Intl.DateTimeFormat(APP_LOCALE, {
  day: "2-digit",
  month: "2-digit",
  year: "numeric",
  timeZone: "Europe/Kyiv",
});

/** «Кешбек · Замовлення № 1042 · 12.12.2026». */
export function bonusEntryText(entry: BonusEntry): string {
  return [
    d.bonusReasons[entry.reason],
    entry.orderNumber === undefined ? null : d.bonusOrder(entry.orderNumber),
    kyivDate.format(new Date(entry.createdAt)),
  ]
    .filter((part) => part !== null)
    .join(" · ");
}

/** The amount of a history line: «+36 ₴», «−120 ₴» (SPENT is always a minus). */
export function bonusEntryAmount(entry: BonusEntry): string {
  return d.bonusAmount(Math.abs(entry.amountUah), entry.reason === "SPENT");
}

/** Hook-free markup of the bonuses (the tests render it in node). */
export function BonusesView({ state }: { state: BonusesState }) {
  if (state.kind === "loading") {
    return <p role="status">{d.bonusesLoading}</p>;
  }
  if (state.kind === "error") {
    return <p role="alert">{d.bonusesError}</p>;
  }
  if (state.kind === "guest") {
    return (
      <>
        {d.bonusesRules.map((rule) => (
          <p key={rule} className={styles.text}>
            {rule}
          </p>
        ))}
        <p className={styles.text}>{d.bonusesSignInText}</p>
        <Link to="/login" className={styles.button}>
          {d.bonusesSignIn}
        </Link>
      </>
    );
  }
  const { account } = state;
  return (
    <>
      <p className={styles.balance} data-bonus-balance="">
        {t.bonusBalanceLabel}:{" "}
        <strong>{d.bonusBalance(account.balanceUah)}</strong>
      </p>
      {d.bonusesRules.map((rule) => (
        <p key={rule} className={styles.text}>
          {rule}
        </p>
      ))}
      <h2 className={styles.subtitle}>{d.bonusesHistory}</h2>
      {account.history.length === 0 ? (
        <p className={styles.text}>{d.bonusesHistoryEmpty}</p>
      ) : (
        <ul className={styles.history}>
          {account.history.map((entry, index) => (
            <li
              key={`${entry.createdAt}-${index}`}
              className={styles.historyRow}
              data-reason={entry.reason}
            >
              <span>{bonusEntryText(entry)}</span>
              <strong>{bonusEntryAmount(entry)}</strong>
            </li>
          ))}
        </ul>
      )}
    </>
  );
}

/** /info/bonuses with its data: GET /api/buyer/bonuses for a buyer, the rules for a guest. */
export function Bonuses() {
  const { isLoggedIn, sessionPending, query } = useBonuses();
  const state: BonusesState =
    sessionPending || (isLoggedIn && query.isPending)
      ? { kind: "loading" }
      : !isLoggedIn
        ? { kind: "guest" }
        : query.data !== undefined
          ? { kind: "buyer", account: query.data }
          : { kind: "error" };
  return <BonusesView state={state} />;
}
