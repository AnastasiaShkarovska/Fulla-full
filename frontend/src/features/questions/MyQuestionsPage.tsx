import { useEffect, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Link, useParams } from "react-router";
import type { QuestionSummary, QuestionThread } from "../../api/types";
import { useDocumentTitle } from "../../shared/documentTitle";
import { errorMessage } from "../../shared/errors";
import { questionTexts as t } from "../../shared/messages";
import { MiniCard } from "../../shared/questions/AskBrand";
import {
  ChatThreadView,
  useReportState,
} from "../../shared/questions/ChatThread";
import {
  formatMessageTime,
  questionServerErrors,
} from "../../shared/questions/questionLogic";
import {
  getMyQuestion,
  getMyQuestions,
  myQuestionKey,
  myQuestionsKey,
  myQuestionsUnreadKey,
  reportAsBuyer,
  writeMyQuestion,
} from "../../shared/questions/questionsApi";
import styles from "./MyQuestions.module.css";

/* ---------- The list, without hooks ---------- */

/**
 * One row: the product, the brand's answer («Відповідь бренду: …») or the buyer's question with
 * «Чекаємо на відповідь бренду», «Нова відповідь» while it is unread.
 */
export function QuestionRow({ question }: { question: QuestionSummary }) {
  return (
    <li>
      <Link
        to={`/questions/${encodeURIComponent(question.id)}`}
        className={styles.item}
        data-unread={question.unread}
      >
        {question.product.photoUrl ? (
          <img
            className={styles.photo}
            src={question.product.photoUrl}
            alt=""
            loading="lazy"
          />
        ) : (
          <span className={styles.photo} aria-hidden="true" />
        )}
        <span className={styles.body}>
          <span className={styles.row}>
            <span className={styles.name}>{question.product.name}</span>
            {question.unread ? (
              <span className={styles.new}>{t.newAnswer}</span>
            ) : (
              <span className={styles.status} data-status={question.status}>
                {t.statuses[question.status]}
              </span>
            )}
          </span>
          <span className={styles.meta}>
            {[
              question.product.brandName,
              question.topic === "OTHER" ? null : t.topics[question.topic],
              formatMessageTime(question.updatedAt),
            ]
              .filter((part) => part !== null)
              .join(" · ")}
          </span>
          <span
            className={styles.preview}
            data-last-author={question.lastAuthor}
          >
            {question.lastAuthor === "BRAND" && (
              <span className={styles.answerLabel}>{t.brandAnswer}: </span>
            )}
            {question.lastMessage ?? t.hiddenMessage}
          </span>
        </span>
      </Link>
    </li>
  );
}

export function MyQuestionsView({
  questions,
}: {
  questions: readonly QuestionSummary[];
}) {
  if (questions.length === 0) {
    return (
      <div className={styles.empty}>
        <p>{t.empty}</p>
        <Link to="/" className={styles.primary}>
          {t.toCatalog}
        </Link>
      </div>
    );
  }
  return (
    <ul className={styles.list}>
      {questions.map((question) => (
        <QuestionRow key={question.id} question={question} />
      ))}
    </ul>
  );
}

/** /questions «Мої питання»: the buyer's threads, newest activity first. */
export function MyQuestionsPage() {
  useDocumentTitle(`${t.myTitle} — FULLA`);
  const questions = useQuery({
    queryKey: myQuestionsKey,
    queryFn: getMyQuestions,
  });
  return (
    <div className={styles.page}>
      <h1 className={styles.title}>{t.myTitle}</h1>
      {questions.isPending && <p role="status">{t.loading}</p>}
      {questions.isError && <p role="alert">{errorMessage(questions.error)}</p>}
      {questions.data !== undefined && (
        <MyQuestionsView questions={questions.data} />
      )}
    </div>
  );
}

/* ---------- One thread ---------- */

/** /questions/:id: the thread as a chat; opening it reads the brand's new answer. */
export function MyQuestionPage() {
  const { id = "" } = useParams();
  const queryClient = useQueryClient();
  const [draft, setDraft] = useState("");
  const [error, setError] = useState<string | null>(null);
  const thread = useQuery({
    queryKey: myQuestionKey(id),
    queryFn: () => getMyQuestion(id),
    retry: false,
  });
  useDocumentTitle(
    `${thread.data?.product.name ?? t.myTitle} — ${t.myTitle} — FULLA`,
  );
  // The server marked it read: the badges follow.
  const loaded = thread.data !== undefined;
  useEffect(() => {
    if (!loaded) return;
    void queryClient.invalidateQueries({ queryKey: myQuestionsUnreadKey });
    void queryClient.invalidateQueries({
      queryKey: myQuestionsKey,
      exact: true,
    });
  }, [loaded, queryClient]);
  const write = useMutation({
    mutationFn: () => writeMyQuestion(id, draft.trim()),
    onSuccess: (updated: QuestionThread) => {
      queryClient.setQueryData(myQuestionKey(id), updated);
      void queryClient.invalidateQueries({
        queryKey: myQuestionsKey,
        exact: true,
      });
      setDraft("");
      setError(null);
    },
    onError: (failure) => {
      const shown = questionServerErrors(failure);
      setError(shown.form ?? shown.fields.text ?? null);
    },
  });
  const reports = useReportState(reportAsBuyer);

  return (
    <div className={styles.page}>
      <Link to="/questions" className={styles.back}>
        ← {t.back}
      </Link>
      {thread.isPending && <p role="status">{t.loading}</p>}
      {thread.isError && (
        <p role="alert">
          {thread.error instanceof Error &&
          "status" in thread.error &&
          thread.error.status === 404
            ? t.notFound
            : errorMessage(thread.error)}
        </p>
      )}
      {thread.data !== undefined && (
        <>
          <div className={styles.head}>
            <h1 className={styles.title}>{t.topics[thread.data.topic]}</h1>
            <MiniCard product={thread.data.product} />
          </div>
          <ChatThreadView
            thread={thread.data}
            reader="BUYER"
            draft={draft}
            sending={write.isPending}
            error={error}
            reported={reports.reported}
            confirmReport={reports.confirm}
            placeholder={t.write}
            closedNote={t.closedNote}
            onDraft={setDraft}
            onSend={() => write.mutate()}
            onReport={reports.onReport}
          />
        </>
      )}
    </div>
  );
}
