import { plusTexts as t } from "../messages.uk";
import styles from "./TryOnTips.module.css";

/**
 * «3 секрети ідеальної примірки»: folded by default (a short, curious line), opened with a
 * click before the photo is chosen and in «Примірка».
 */
export function TryOnTips() {
  return (
    <details className={styles.tips}>
      <summary className={styles.summary}>{t.tipsSummary}</summary>
      <ol className={styles.list}>
        {t.tips.map((tip) => (
          <li key={tip}>{tip}</li>
        ))}
      </ol>
    </details>
  );
}
