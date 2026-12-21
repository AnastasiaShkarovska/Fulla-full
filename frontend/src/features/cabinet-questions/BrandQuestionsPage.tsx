import { useContext, useState } from "react";
import {
  QueryClientContext,
  useMutation,
  useQuery,
  useQueryClient,
} from "@tanstack/react-query";
import { NavLink, useSearchParams } from "react-router";
import type {
  BrandQuestionCounts,
  BrandQuestionFilter,
  QuestionSummary,
  QuestionThread,
} from "../../api/types";
import { useDocumentTitle } from "../../shared/documentTitle";
import { errorMessage } from "../../shared/errors";
import {
  brandQuestionTexts as b,
  questionTexts as t,
} from "../../shared/messages";
import { MiniCard } from "../../shared/questions/AskBrand";
import {
  ChatThreadView,
  useReportState,
} from "../../shared/questions/ChatThread";
import {
  askedByLabel,
  badgeLabel,
  formatMessageTime,
  questionServerErrors,
} from "../../shared/questions/questionLogic";
import {
  answerQuestion,
  brandQuestionCountsKey,
  brandQuestionKey,
  brandQuestionsKey,
  brandQuestionsListKey,
  closeQuestion,
  getBrandQuestion,
  getBrandQuestionCounts,
  getBrandQuestions,
  reportAsBrand,
} from "../../shared/questions/questionsApi";
import styles from "./BrandQuestions.module.css";

export const BRAND_QUESTION_TABS: readonly BrandQuestionFilter[] = [
  "NEW",
  "ANSWERED",
  "CLOSED",
];

export function filterOf(value: string | null): BrandQuestionFilter {
  return (BRAND_QUESTION_TABS as readonly (string | null)[]).includes(value)
    ? (value as BrandQuestionFilter)
    : "NEW";
}

/** «Розмір і заміри · …» only for a chosen topic: the card's question has none (OTHER). */
export function topicLabel(topic: QuestionSummary["topic"]): string | null {
  return topic === "OTHER" ? null : t.topics[topic];
}

/** A tab's number: «Без відповіді» = OPEN, «Відповіли» = ANSWERED, «Закриті» = CLOSED. */
export function tabCount(
  counts: BrandQuestionCounts | undefined,
  tab: BrandQuestionFilter,
): number | null {
  if (counts === undefined) return null;
  return tab === "NEW"
    ? counts.open
    : tab === "ANSWERED"
      ? counts.answered
      : counts.closed;
}

/* ---------- The menu ---------- */

/** «Питання» of the cabinet menu with the badge of questions waiting for an answer. */
export function QuestionsNavLabel({ count }: { count: number }) {
  return (
    <>
      {b.nav}
      {count > 0 && (
        <span className={styles.navBadge} aria-label={b.navNew(count)}>
          {badgeLabel(count)}
        </span>
      )}
    </>
  );
}

export function BrandQuestionsNavLink() {
  if (useContext(QueryClientContext) === undefined) return null;
  return <BrandQuestionsNavLinkInner />;
}

function BrandQuestionsNavLinkInner() {
  const counts = useQuery({
    queryKey: brandQuestionCountsKey,
    queryFn: getBrandQuestionCounts,
    refetchInterval: 60_000,
  });
  return (
    <NavLink to="/brand/questions">
      <QuestionsNavLabel count={counts.data?.open ?? 0} />
    </NavLink>
  );
}

/* ---------- The list, without hooks ---------- */

export function BrandQuestionItem({
  question,
  current,
  onOpen,
}: {
  question: QuestionSummary;
  current: boolean;
  onOpen: () => void;
}) {
  return (
    <li>
      <button
        type="button"
        className={styles.item}
        aria-current={current ? "true" : undefined}
        data-overdue={question.overdue}
        onClick={onOpen}
      >
        {question.product.photoUrl ? (
          <img
            className={styles.itemPhoto}
            src={question.product.photoUrl}
            alt=""
            loading="lazy"
          />
        ) : (
          <span className={styles.itemPhoto} aria-hidden="true" />
        )}
        <span className={styles.itemBody}>
          <span className={styles.itemHead}>
            <span className={styles.itemName}>{question.product.name}</span>
            <span className={styles.meta}>
              {formatMessageTime(question.updatedAt)}
            </span>
          </span>
          {/* The buyer's first name and initial only — never the e-mail or phone. */}
          <span className={styles.meta}>
            {[askedByLabel(question.askedBy), topicLabel(question.topic)]
              .filter((part) => part !== null)
              .join(" · ")}
          </span>
          <span className={styles.preview}>
            {question.lastMessage ?? t.hiddenMessage}
          </span>
          {question.overdue && (
            <span className={styles.overdue}>{b.overdue}</span>
          )}
          {question.status === "ANSWERED" && (
            <span className={styles.answered}>✓ {b.answered}</span>
          )}
        </span>
      </button>
    </li>
  );
}

/* ---------- The page ---------- */

/**
 * /brand/questions «Питання покупців»: the private questions about the brand's products (only the
 * buyer who asked and this brand see them). Tabs «Без відповіді · N» / «Відповіли» / «Закриті»
 * (the overdue ones first and highlighted), the chosen thread as a chat with «Відповісти» and
 * «Закрити». ?filter= and ?id= keep the choice in the address.
 */
export function BrandQuestionsPage() {
  useDocumentTitle(`${b.title} — FULLA`);
  const [params, setParams] = useSearchParams();
  const filter = filterOf(params.get("filter"));
  const openId = params.get("id");
  const counts = useQuery({
    queryKey: brandQuestionCountsKey,
    queryFn: getBrandQuestionCounts,
  });
  const list = useQuery({
    queryKey: brandQuestionsListKey(filter),
    queryFn: () => getBrandQuestions(filter),
  });

  const choose = (next: {
    filter?: BrandQuestionFilter;
    id?: string | null;
  }) => {
    const query = new URLSearchParams();
    const nextFilter = next.filter ?? filter;
    if (nextFilter !== "NEW") query.set("filter", nextFilter);
    const nextId = next.id === undefined ? openId : next.id;
    if (nextId !== null) query.set("id", nextId);
    setParams(query, { replace: false });
  };

  return (
    <div className={styles.page}>
      <h1 className={styles.title}>{b.title}</h1>
      <p className={styles.muted}>{b.privateNote}</p>
      <div className={styles.tabs} role="group" aria-label={b.tabsLabel}>
        {BRAND_QUESTION_TABS.map((tab) => {
          const count = tabCount(counts.data, tab);
          return (
            <button
              key={tab}
              type="button"
              className={styles.tab}
              aria-pressed={tab === filter}
              onClick={() => choose({ filter: tab, id: null })}
            >
              {count === null ? b.tabs[tab] : b.tabCount(b.tabs[tab], count)}
            </button>
          );
        })}
      </div>
      {(counts.data?.overdue ?? 0) > 0 && (
        <p className={styles.overdueSummary} role="status">
          {b.overdueSummary(counts.data?.overdue ?? 0)}
        </p>
      )}
      <div className={styles.columns} data-open={openId !== null}>
        <div>
          {list.isPending && <p role="status">{t.loading}</p>}
          {list.isError && <p role="alert">{errorMessage(list.error)}</p>}
          {list.data?.length === 0 && (
            <p className={styles.muted}>{b.empty[filter]}</p>
          )}
          <ul className={styles.list}>
            {list.data?.map((question) => (
              <BrandQuestionItem
                key={question.id}
                question={question}
                current={question.id === openId}
                onOpen={() => choose({ id: question.id })}
              />
            ))}
          </ul>
        </div>
        <section className={styles.panel} aria-live="polite">
          {openId === null ? (
            <p className={styles.muted}>{b.choose}</p>
          ) : (
            <BrandThread
              key={openId}
              id={openId}
              onBack={() => choose({ id: null })}
            />
          )}
        </section>
      </div>
    </div>
  );
}

function BrandThread({ id, onBack }: { id: string; onBack: () => void }) {
  const queryClient = useQueryClient();
  const [draft, setDraft] = useState("");
  const [error, setError] = useState<string | null>(null);
  const thread = useQuery({
    queryKey: brandQuestionKey(id),
    queryFn: () => getBrandQuestion(id),
    retry: false,
  });
  const updated = (next: QuestionThread) => {
    queryClient.setQueryData(brandQuestionKey(id), next);
    void queryClient.invalidateQueries({ queryKey: brandQuestionsKey });
    setError(null);
  };
  const failed = (failure: unknown) => {
    const shown = questionServerErrors(failure);
    setError(shown.form ?? shown.fields.text ?? null);
  };
  const answer = useMutation({
    mutationFn: () => answerQuestion(id, draft.trim()),
    onSuccess: (next) => {
      updated(next);
      setDraft("");
    },
    onError: failed,
  });
  const close = useMutation({
    mutationFn: () => closeQuestion(id),
    onSuccess: updated,
    onError: failed,
  });
  const reports = useReportState(reportAsBrand);

  if (thread.isPending) return <p role="status">{t.loading}</p>;
  if (thread.isError) return <p role="alert">{errorMessage(thread.error)}</p>;
  const data = thread.data;
  return (
    <>
      <button type="button" className={styles.back} onClick={onBack}>
        ← {b.back}
      </button>
      <div className={styles.panelHead}>
        <h2 className={styles.panelTitle}>
          {[topicLabel(data.topic), askedByLabel(data.askedBy)]
            .filter((part) => part !== null)
            .join(" · ")}
        </h2>
        {data.overdue && <span className={styles.overdue}>{b.overdue}</span>}
        {data.status === "ANSWERED" && (
          <span className={styles.answered}>✓ {b.answered}</span>
        )}
      </div>
      <MiniCard product={data.product} />
      <div className={styles.controls}>
        {data.status !== "CLOSED" && (
          <button
            type="button"
            className={styles.closeButton}
            title={b.closeHint}
            disabled={close.isPending}
            onClick={() => close.mutate()}
          >
            {b.close}
          </button>
        )}
      </div>
      <ChatThreadView
        thread={data}
        reader="BRAND"
        draft={draft}
        sending={answer.isPending}
        error={error}
        reported={reports.reported}
        confirmReport={reports.confirm}
        placeholder={b.write}
        sendLabel={b.reply}
        closedNote={b.closed}
        onDraft={setDraft}
        onSend={() => answer.mutate()}
        onReport={reports.onReport}
      />
    </>
  );
}
