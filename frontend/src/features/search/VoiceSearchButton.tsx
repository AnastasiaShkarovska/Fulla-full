import { MicIcon } from "../../shared/icons";
import { voiceSearchTexts as t } from "../../shared/messages";
import styles from "./VoiceSearch.module.css";

/**
 * 🎤 inside the header search field, before «ЗНАЙТИ»: a round button; olive with a pulsing
 * ring while it listens. Nothing where the browser can't recognise speech.
 */
export function VoiceSearchButton({
  supported,
  listening,
  onToggle,
  className,
}: {
  supported: boolean;
  listening: boolean;
  onToggle: () => void;
  className?: string;
}) {
  if (!supported) return null;
  return (
    <button
      type="button"
      className={`${styles.mic} ${className ?? ""}`}
      aria-label={listening ? t.stop : t.start}
      title={listening ? t.stop : t.start}
      aria-pressed={listening}
      data-listening={listening}
      // Keeps the focus in the field (the cursor stays where the text goes).
      onMouseDown={(event) => event.preventDefault()}
      onClick={onToggle}
    >
      <MicIcon className={styles.icon} />
    </button>
  );
}

/** The voice error under the field (role="alert"); nothing without one. */
export function VoiceSearchError({
  text,
  className,
}: {
  text: string | null;
  className?: string;
}) {
  if (text === null) return null;
  return (
    <p className={`${styles.error} ${className ?? ""}`} role="alert">
      {text}
    </p>
  );
}
