import { useRef, type Ref, type SyntheticEvent } from "react";
import { ChevronLeftIcon, RotateIcon } from "../icons";
import { productCardTexts as t } from "../messages";
import { useNoDragStart } from "./parts";
import styles from "./FlipButton.module.css";

interface FlipButtonProps {
  /** front: «ПЕРЕВЕРНУТИ» at the bottom of the info; back: «НАЗАД» in the same place. */
  side: "front" | "back";
  onFlip: () => void;
}

/**
 * «↻ ПЕРЕВЕРНУТИ» / «↻ НАЗАД»: the flip button of the open card (OpenProductCard: the swipe
 * feed and the product modal of every page; tiles have none). Across the info
 * column, at its bottom; «НАЗАД» in the same place on the back. A plain <button>, so Enter and
 * Space work; pressing it
 * never starts a swipe (the native pointer start is stopped like ♥'s), and its click never
 * reaches the card (no second flip, no «open the full card»). data-no-swipe keeps the feed's
 * keys off it.
 */
export function FlipButton({ side, onFlip }: FlipButtonProps) {
  const ref = useRef<HTMLButtonElement>(null);
  useNoDragStart(ref, side);
  return <FlipButtonView side={side} onFlip={onFlip} buttonRef={ref} />;
}

/** The parts of an event the button reads (a React event fits). */
type StoppableEvent = Pick<SyntheticEvent, "stopPropagation">;

/** Hook-free markup of FlipButton (the tests call it in node). */
export function FlipButtonView({
  side,
  onFlip,
  buttonRef,
}: FlipButtonProps & { buttonRef?: Ref<HTMLButtonElement> }) {
  const stop = (event: StoppableEvent) => event.stopPropagation();
  return (
    <button
      ref={buttonRef}
      type="button"
      className={styles.flip}
      data-side={side}
      data-flip-button=""
      data-no-swipe=""
      draggable={false}
      aria-label={side === "front" ? t.flipLabel : t.backLabel}
      onPointerDown={stop}
      onClick={(event) => {
        stop(event);
        onFlip();
      }}
    >
      {side === "front" ? (
        <>
          <RotateIcon className={styles.icon} />
          {t.flip}
        </>
      ) : (
        <>
          <ChevronLeftIcon className={styles.icon} aria-hidden="true" />
          {/* A narrow card (a phone): only ‹, the name stays in aria-label. */}
          <span className={styles.backText}>{t.back}</span>
        </>
      )}
    </button>
  );
}
