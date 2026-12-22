import { useEffect, useRef, useState } from "react";
import type { QuestionMessage, QuestionThread } from "../../api/types";
import { questionTexts as t } from "../messages";
import { canSend, formatMessageTime, isSendKey } from "./questionLogic";
import { QUESTION_TEXT_MAX } from "./questionsApi";
import styles from "./Questions.module.css";

export interface ChatThreadViewProps {
  /** null: nothing is written yet (the card's chat before the first message). */
  thread: QuestionThread | null;
  /** The hint in place of the messages while there is no thread. */
  emptyText?: string;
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
 * A thread as a chat: own messages light green on the right, the other side's
 * grey on the left; «Повідомлення приховано модератором» for a hidden one; «Поскаржитися» under
 * the other side's messages (asks once more). The messages scroll and stay at the newest one; the
 * input is under them while the thread is open: Enter sends, Shift+Enter is a new line.
 * Text is rendered as text (React escapes it): no HTML, links and phones stay plain.
 */
export function ChatThreadView({
  thread,
  emptyText,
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
  const messages = thread?.messages ?? [];
  const otherName =
    reader === "BUYER"
      ? thread?.product.brandName
      : (thread?.askedBy ?? t.buyer);
  const { scrollRef, onScroll } = useStickToNewest(messages.at(-1));
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const send = () => {
    if (!canSend(draft) || sending) return;
    onSend();
    // The next message can be typed at once (and a phone keeps its keyboard).
    inputRef.current?.focus();
  };
  return (
    <section className={styles.chat}>
      <div
        ref={scrollRef}
        className={styles.scroll}
        role="log"
        aria-label={t.threadLabel}
        tabIndex={0}
        onScroll={onScroll}
      >
        {thread === null && emptyText !== undefined && (
          <p className={styles.emptyChat}>{emptyText}</p>
        )}
        <ol className={styles.messages}>
          {messages.map((message) => {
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
      </div>
      {thread === null || thread.canReply ? (
        <form
          className={styles.composer}
          onSubmit={(event) => {
            event.preventDefault();
            send();
          }}
        >
          <textarea
            ref={inputRef}
            aria-label={t.writeLabel}
            className={styles.textarea}
            value={draft}
            maxLength={QUESTION_TEXT_MAX}
            readOnly={sending}
            enterKeyHint="send"
            placeholder={placeholder}
            rows={1}
            onChange={(event) => onDraft(event.target.value)}
            onKeyDown={(event) => {
              if (!isSendKey(event)) return;
              event.preventDefault();
              // A held key sends once.
              if (!event.repeat) send();
            }}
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

/** How close to the end (px) still counts as reading the newest message. */
const NEAR_END = 48;

/**
 * Keeps the messages at the newest one: on opening, after an own message, and on the other side's
 * one unless the reader has scrolled up to older messages. A change of the area's size (the dialog
 * opens, a phone's keyboard) keeps the place too.
 */
function useStickToNewest(newest: QuestionMessage | undefined) {
  const scrollRef = useRef<HTMLDivElement>(null);
  const atEnd = useRef(true);
  const newestId = newest?.id;
  const mine = newest?.mine ?? false;
  useEffect(() => {
    const area = scrollRef.current;
    if (area === null || newestId === undefined) return;
    if (mine) atEnd.current = true;
    if (atEnd.current) area.scrollTop = area.scrollHeight;
  }, [newestId, mine]);
  useEffect(() => {
    const area = scrollRef.current;
    if (area === null) return;
    const observer = new ResizeObserver(() => {
      if (atEnd.current) area.scrollTop = area.scrollHeight;
    });
    observer.observe(area);
    return () => observer.disconnect();
  }, []);
  const onScroll = () => {
    const area = scrollRef.current;
    if (area === null) return;
    atEnd.current =
      area.scrollHeight - area.scrollTop - area.clientHeight < NEAR_END;
  };
  return { scrollRef, onScroll };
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
