import { useState } from "react";
import type { QuestionMessage, QuestionThread } from "../../api/types";
import { questionTexts as t } from "../messages";
import { canSend, formatMessageTime } from "./questionLogic";
import { QUESTION_TEXT_MAX } from "./questionsApi";
import styles from "./Questions.module.css";

export interface ChatThreadViewProps {
  thread: QuestionThread;
  /** Who reads: the buyer («Мої питання») or the brand (the cabinet). */
  reader: "BUYER" | "BRAND";
  draft: string;
  sending: boolean;
  error: string | null;
  /** The messages reported in this visit (besides `reportedByMe`). */
  reported: ReadonlySet<string>;
  /** The message whose «Поскаржитися» asks once more. */
  confirmReport: string | null;
  placeholder: string;
  /** The send button: «Надіслати» (default), «Відповісти» in the brand cabinet. */
  sendLabel?: string;
  closedNote: string;
  onDraft: (text: string) => void;
  onSend: () => void;
  onReport: (message: QuestionMessage) => void;
}

/**
 * A thread as a chat, without hooks: own messages light green on the right, the other side's
 * grey on the left; «Повідомлення приховано модератором» for a hidden one; «Поскаржитися» under
 * the other side's messages (asks once more); «Написати…» and «Надіслати» while it is open.
 * Text is rendered as text (React escapes it): no HTML, links and phones stay plain.
 */
export function ChatThreadView({
  thread,
  reader,
  draft,
  sending,
  error,
  reported,
  confirmReport,
  placeholder,
  sendLabel = t.sendMessage,
  closedNote,
  onDraft,
  onSend,
  onReport,
}: ChatThreadViewProps) {
  const otherName =
    reader === "BUYER" ? thread.product.brandName : (thread.askedBy ?? t.buyer);
  return (
    <section className={styles.chat} aria-label={t.threadLabel}>
      <ol className={styles.messages}>
        {thread.messages.map((message) => {
          const isReported = message.reportedByMe || reported.has(message.id);
          return (
            <li
              key={message.id}
              className={styles.message}
              data-mine={message.mine}
              data-hidden={message.hidden}
            >
              <p className={styles.bubble}>
                {message.hidden ? t.hiddenMessage : message.text}
              </p>
              <span className={styles.messageMeta}>
                <span>
                  {message.mine ? t.you : otherName} ·{" "}
                  <time dateTime={message.createdAt}>
                    {formatMessageTime(message.createdAt)}
                  </time>
                </span>
                {!message.mine &&
                  !message.hidden &&
                  (isReported ? (
                    <span role="status">{t.reported}</span>
                  ) : (
                    <button
                      type="button"
                      className={styles.reportButton}
                      onClick={() => onReport(message)}
                    >
                      {confirmReport === message.id
                        ? t.reportConfirm
                        : t.report}
                    </button>
                  ))}
              </span>
            </li>
          );
        })}
      </ol>
      {thread.canReply ? (
        <form
          className={styles.composer}
          onSubmit={(event) => {
            event.preventDefault();
            if (canSend(draft) && !sending) onSend();
          }}
        >
          <textarea
            aria-label={t.writeLabel}
            className={styles.textarea}
            value={draft}
            maxLength={QUESTION_TEXT_MAX + 50}
            placeholder={placeholder}
            rows={2}
            onChange={(event) => onDraft(event.target.value)}
          />
          <button
            type="submit"
            className={styles.primary}
            disabled={sending || !canSend(draft)}
          >
            {sendLabel}
          </button>
        </form>
      ) : (
        <p className={styles.note}>{closedNote}</p>
      )}
      {error !== null && (
        <p className={styles.error} role="alert">
          {error}
        </p>
      )}
    </section>
  );
}

/** The state of the chat's reports: what was reported now, and the second press. */
export function useReportState(report: (messageId: string) => Promise<void>) {
  const [reported, setReported] = useState<ReadonlySet<string>>(new Set());
  const [confirm, setConfirm] = useState<string | null>(null);
  const onReport = (message: QuestionMessage) => {
    if (confirm !== message.id) {
      setConfirm(message.id);
      return;
    }
    setConfirm(null);
    void report(message.id).then(() =>
      setReported((old) => new Set([...old, message.id])),
    );
  };
  return { reported, confirm, onReport };
}
