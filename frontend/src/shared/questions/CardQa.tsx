import { useContext, useState, type SyntheticEvent } from "react";
import { QueryClientContext, useQuery } from "@tanstack/react-query";
import type { ProductQaPage } from "../../api/types";
import { questionTexts as t } from "../messages";
import {
  askedByLabel,
  formatMessageTime,
  qaVisibleCount,
} from "./questionLogic";
import { getProductQa, productQaKey } from "./questionsApi";
import styles from "./Questions.module.css";

const stop = (event: Pick<SyntheticEvent, "stopPropagation">) =>
  event.stopPropagation();

/**
 * «Питання і відповіді · N» on the back of the open card, without hooks: the public threads the
 * brand chose (the first question, the brand's first answer, «Олена К.» or «Покупець»), folded
 * to QA_SHOWN with «Показати ще». Plain text only: React escapes it. Clicks inside never flip or
 * swipe the card.
 */
export function CardQaView({
  page,
  expanded,
  onMore,
  onLess,
}: {
  page: ProductQaPage | null;
  expanded: number;
  onMore: () => void;
  onLess: () => void;
}) {
  const count = page?.count ?? 0;
  const items = page?.items ?? [];
  const visible = qaVisibleCount(items.length, expanded);
  return (
    <section
      className={styles.section}
      aria-label={t.qaTitle(count)}
      data-no-flip=""
      data-no-swipe=""
      onClick={stop}
      onPointerDown={stop}
      onKeyDown={stop}
    >
      <h3 className={styles.title}>{t.qaTitle(count)}</h3>
      {page !== null && count === 0 && (
        <p className={styles.muted}>{t.qaEmpty}</p>
      )}
      {visible > 0 && (
        <ul className={styles.qaList}>
          {items.slice(0, visible).map((item) => (
            <li key={item.id} className={styles.qaItem}>
              <p className={styles.qaMeta}>
                {askedByLabel(item.askedBy)} · {t.topics[item.topic]} ·{" "}
                {formatMessageTime(item.askedAt)}
              </p>
              <p className={styles.qaQuestion}>{item.question}</p>
              <p className={styles.qaAnswer}>
                <span className={styles.qaAnswerLabel}>{t.brandAnswer}</span>
                {item.answer}
              </p>
            </li>
          ))}
        </ul>
      )}
      {visible < items.length && (
        <button type="button" className={styles.linkButton} onClick={onMore}>
          {t.showMore}
        </button>
      )}
      {expanded > 0 && visible >= items.length && items.length > 0 && (
        <button type="button" className={styles.linkButton} onClick={onLess}>
          {t.showLess}
        </button>
      )}
    </section>
  );
}

/** The public Q&A of the open card. Needs TanStack Query (nothing in tests without it). */
export function CardQa({ productId }: { productId: string }) {
  if (useContext(QueryClientContext) === undefined) return null;
  return <CardQaInner productId={productId} />;
}

function CardQaInner({ productId }: { productId: string }) {
  const [expanded, setExpanded] = useState(0);
  const page = useQuery({
    queryKey: productQaKey(productId),
    queryFn: () => getProductQa(productId),
  });
  return (
    <CardQaView
      page={page.data ?? null}
      expanded={expanded}
      onMore={() => setExpanded((value) => value + 1)}
      onLess={() => setExpanded(0)}
    />
  );
}
