import { useEffect, useRef, type ComponentType, type Ref } from "react";
import {
  CartIcon,
  CloseIcon,
  HeartIcon,
  RotateIcon,
  UndoIcon,
} from "../../shared/icons";
import { feedTexts as t } from "../../shared/messages";
import { useMediaQuery } from "../../shared/useMediaQuery";
import styles from "./FeedPage.module.css";

/**
 * A device with a mouse or trackpad (desktop, a tablet with a keyboard and trackpad) — not
 * the screen width: a phone never gets the keyboard block. The CSS repeats the same query.
 */
export const KEYBOARD_HINT_QUERY = "(hover: hover) and (pointer: fine)";

/** True when the keyboard block should be shown, for the given matchMedia. */
export function showsKeyboardHint(
  matchMedia: (query: string) => { matches: boolean },
): boolean {
  return matchMedia(KEYBOARD_HINT_QUERY).matches;
}

/** The same icons as on the feed buttons, in the order of t.hintLines. */
const LINE_ICONS: readonly ComponentType<{ className?: string }>[] = [
  HeartIcon,
  CloseIcon,
  RotateIcon,
  CartIcon,
  UndoIcon,
];

interface HintDialogProps {
  open: boolean;
  onClose: () => void;
}

type HintDialogViewProps = HintDialogProps & {
  showKeyboard: boolean;
  dialogRef?: Ref<HTMLDialogElement>;
};

/**
 * The markup of the hint, without hooks. Exported for the tests, which read its element tree
 * in node (there is no DOM test library in the project). Use HintDialog.
 */
export function HintDialogView({
  onClose,
  showKeyboard,
  dialogRef,
}: HintDialogViewProps) {
  return (
    <dialog
      ref={dialogRef}
      className={styles.hintDialog}
      aria-labelledby="feed-hint-title"
      // Esc and dialog.close() both end here.
      onClose={onClose}
      onClick={(event) => {
        // The content fills the dialog box, so a click on the dialog itself is the backdrop.
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <div className={styles.hintContent}>
        <button
          type="button"
          className={styles.hintClose}
          aria-label={t.hintClose}
          title={t.hintClose}
          onClick={onClose}
        >
          <CloseIcon />
        </button>
        <h2 id="feed-hint-title" className={styles.hintTitle}>
          {t.hintTitle}
        </h2>
        <ul className={styles.hintList}>
          {t.hintLines.map((line, index) => {
            const Icon = LINE_ICONS[index] ?? HeartIcon;
            return (
              <li key={line.action} className={styles.hintRow}>
                <span className={styles.hintIcon} aria-hidden="true">
                  <Icon />
                </span>
                <span>
                  <strong>{line.action}</strong> — {line.text}
                </span>
              </li>
            );
          })}
        </ul>
        {showKeyboard && (
          <div className={styles.hintKeyboard}>
            <h3 className={styles.hintKeyboardTitle}>{t.hintKeyboardTitle}</h3>
            <ul className={styles.hintKeys}>
              {t.hintKeys.map((item) => (
                <li key={item.text} className={styles.hintKeyItem}>
                  {item.keys.map((key, index) => (
                    <span key={key.shown} className={styles.hintKeyGroup}>
                      {index > 0 && <span>{t.hintKeysOr}</span>}
                      <kbd className={styles.hintKbd}>
                        <span aria-hidden="true">{key.shown}</span>
                        <span className={styles.visuallyHidden}>
                          {key.spoken}
                        </span>
                      </kbd>
                    </span>
                  ))}
                  <span>{item.text}</span>
                </li>
              ))}
            </ul>
          </div>
        )}
        <button type="button" className={styles.hintGotIt} onClick={onClose}>
          {t.hintGotIt}
        </button>
      </div>
    </dialog>
  );
}

/**
 * The «?» instruction. A native modal <dialog>: focus stays inside, Esc closes it,
 * focus returns to the «?» button. A click on the backdrop or «Зрозуміло» closes it too.
 */
export function HintDialog({ open, onClose }: HintDialogProps) {
  const ref = useRef<HTMLDialogElement>(null);
  const showKeyboard = useMediaQuery(KEYBOARD_HINT_QUERY);

  useEffect(() => {
    const dialog = ref.current;
    if (dialog === null) return;
    if (open && !dialog.open) dialog.showModal();
    if (!open && dialog.open) dialog.close();
  }, [open]);

  return (
    <HintDialogView
      open={open}
      onClose={onClose}
      showKeyboard={showKeyboard}
      dialogRef={ref}
    />
  );
}
