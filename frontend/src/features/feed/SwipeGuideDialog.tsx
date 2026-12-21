import { useEffect, useRef, type RefObject } from "react";
import { CloseIcon, SwipeIcon } from "../../shared/icons";
import { swipeGuideTexts as t } from "../../shared/messages";
import {
  handleCancelEvent,
  isBackdropClick,
  openModal,
} from "../../shared/modalControl";
import styles from "./FeedPage.module.css";

/** The lines of the window, in order (each a key of swipeGuideTexts, editable without code). */
export const SWIPE_GUIDE_LINES = [
  t.lineSwipe,
  t.lineLearns,
  t.lineSettings,
  t.lineMix,
  t.lineFavorites,
] as const;

/**
 * The third round button beside ✦ and «?»: the hand of the swipe, the same circle as «?»
 * (.hintButton), its tooltip on hover and keyboard focus.
 */
export function SwipeGuideButton({
  onOpen,
  className = "",
}: {
  /** Gets the button pressed: the focus goes back to it when the window closes. */
  onOpen: (button: HTMLButtonElement) => void;
  className?: string;
}) {
  return (
    <span className={`${styles.guideItem} ${className}`}>
      <button
        type="button"
        className={styles.hintButton}
        aria-label={t.open}
        aria-haspopup="dialog"
        data-swipe-guide=""
        onClick={(event) => onOpen(event.currentTarget)}
      >
        {/* The neighbours' line weight (✦, «?»: 1.5). */}
        <SwipeIcon strokeWidth={1.5} />
      </button>
      <span className={styles.hintTooltip} aria-hidden="true">
        {t.open}
      </span>
    </span>
  );
}

interface SwipeGuideViewProps {
  onClose: () => void;
  dialogRef?: RefObject<HTMLDialogElement | null>;
  startRef?: RefObject<HTMLButtonElement | null>;
}

/** The window's markup, without hooks (the tests read it in node). Use SwipeGuideDialog. */
export function SwipeGuideView({
  onClose,
  dialogRef,
  startRef,
}: SwipeGuideViewProps) {
  return (
    <dialog
      ref={dialogRef}
      className={styles.hintDialog}
      aria-labelledby="swipe-guide-title"
      data-swipe-guide-dialog=""
      // Esc: closed through `open`, so React state and the element never disagree.
      onCancel={(event) => handleCancelEvent(event, onClose)}
      onClick={(event) => {
        if (isBackdropClick(event)) onClose();
      }}
    >
      <div className={styles.hintContent}>
        <button
          type="button"
          className={styles.hintClose}
          aria-label={t.close}
          title={t.close}
          onClick={onClose}
        >
          <CloseIcon />
        </button>
        <h2
          id="swipe-guide-title"
          className={`${styles.hintTitle} ${styles.guideTitle}`}
        >
          {t.title}
        </h2>
        <ul className={styles.guideList}>
          {SWIPE_GUIDE_LINES.map((line) => (
            <li key={line} className={styles.guideLine}>
              {line}
            </li>
          ))}
        </ul>
        <button
          ref={startRef}
          type="button"
          className={styles.guideStart}
          onClick={onClose}
        >
          {t.start}
        </button>
      </div>
    </dialog>
  );
}

/**
 * «Як працює свайп-стрічка»: the same native modal <dialog> as the «?» hint — focus inside,
 * Esc, a click on the backdrop, ✕ and «Почати свайпати» close it; the focus goes back to the
 * button that opened it (openModal).
 */
export function SwipeGuideDialog({
  open,
  onClose,
  opener,
}: {
  open: boolean;
  onClose: () => void;
  opener: RefObject<HTMLButtonElement | null>;
}) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const startRef = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    const dialog = dialogRef.current;
    if (!open || dialog === null) return;
    return openModal(dialog, opener.current, startRef.current);
  }, [open, opener]);
  return (
    <SwipeGuideView
      onClose={onClose}
      dialogRef={dialogRef}
      startRef={startRef}
    />
  );
}
