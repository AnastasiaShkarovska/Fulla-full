import { useEffect, useId, useRef, type Ref, type RefObject } from "react";
import type { MeasurementKey } from "../../api/types";
import { CloseIcon } from "../icons";
import { tailoringTexts as t } from "../messages";
import { handleCancelEvent, isBackdropClick, openModal } from "../modalControl";
import { MEASUREMENTS } from "./measurements";
import styles from "./Tailoring.module.css";

/** Where each measurement is taken on the silhouette (viewBox 0 0 200 400). */
const LINES: Record<
  MeasurementKey,
  { x1: number; y1: number; x2: number; y2: number; lx: number; ly: number }
> = {
  height: { x1: 182, y1: 16, x2: 182, y2: 382, lx: 192, ly: 200 },
  shoulders: { x1: 60, y1: 80, x2: 140, y2: 80, lx: 100, ly: 74 },
  chest: { x1: 64, y1: 112, x2: 136, y2: 112, lx: 100, ly: 107 },
  waist: { x1: 74, y1: 162, x2: 126, y2: 162, lx: 100, ly: 157 },
  hips: { x1: 66, y1: 204, x2: 134, y2: 204, lx: 100, ly: 199 },
  sleeve: { x1: 58, y1: 84, x2: 42, y2: 198, lx: 34, ly: 140 },
  inseam: { x1: 97, y1: 234, x2: 95, y2: 378, lx: 86, ly: 310 },
};

const BODY =
  "M92 70 L62 78 Q52 82 50 96 L38 198 L50 201 L64 112 L70 148 Q73 160 74 166 " +
  "Q66 186 66 206 L72 380 L94 380 L98 234 L102 234 L106 380 L128 380 L134 206 " +
  "Q134 186 126 166 Q127 160 130 148 L136 112 L150 201 L162 198 L150 96 Q148 82 138 78 L108 70 Z";

/**
 * A front silhouette with a line per measurement: the asked ones in gold with their number,
 * the others faint. Decorative for a screen reader: the numbered tips say the same.
 */
export function MeasureFigure({ keys }: { keys: readonly MeasurementKey[] }) {
  return (
    <svg
      className={styles.figure}
      viewBox="0 0 200 400"
      role="img"
      aria-label={t.guideFigure}
    >
      <circle cx="100" cy="40" r="22" className={styles.figureBody} />
      <rect
        x="92"
        y="58"
        width="16"
        height="14"
        className={styles.figureBody}
      />
      <path d={BODY} className={styles.figureBody} />
      {MEASUREMENTS.map((m) => {
        const line = LINES[m.key];
        const index = keys.indexOf(m.key);
        const asked = index >= 0;
        return (
          <g
            key={m.key}
            className={asked ? styles.figureLine : styles.figureLineFaint}
            data-measurement={m.key}
          >
            <line x1={line.x1} y1={line.y1} x2={line.x2} y2={line.y2} />
            {asked && (
              <text
                x={line.lx}
                y={line.ly}
                className={styles.figureNumber}
                textAnchor="middle"
              >
                {index + 1}
              </text>
            )}
          </g>
        );
      })}
    </svg>
  );
}

/** «Як правильно виміряти»: the silhouette and a tip per asked measurement. */
export function MeasureGuide({
  keys,
  open,
  onClose,
  opener,
}: {
  keys: readonly MeasurementKey[];
  open: boolean;
  onClose: () => void;
  opener: RefObject<HTMLElement | null>;
}) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const closeRef = useRef<HTMLButtonElement>(null);
  const titleId = useId();

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!open || dialog === null) return;
    return openModal(dialog, opener.current, closeRef.current);
  }, [open, opener]);

  if (!open) return null;
  return (
    <dialog
      ref={dialogRef}
      className={styles.guide}
      aria-labelledby={titleId}
      data-no-flip=""
      data-no-swipe=""
      onCancel={(event) => {
        event.stopPropagation();
        handleCancelEvent(event, onClose);
      }}
      onPointerDown={(event) => event.stopPropagation()}
      onKeyDown={(event) => event.stopPropagation()}
      onClick={(event) => {
        event.stopPropagation();
        if (isBackdropClick(event)) onClose();
      }}
    >
      <MeasureGuideContent
        keys={keys}
        titleId={titleId}
        onClose={onClose}
        closeRef={closeRef}
      />
    </dialog>
  );
}

/** The guide's content, without hooks (the tests render it in node). */
export function MeasureGuideContent({
  keys,
  titleId,
  onClose,
  closeRef,
}: {
  keys: readonly MeasurementKey[];
  titleId: string;
  onClose: () => void;
  closeRef?: Ref<HTMLButtonElement>;
}) {
  return (
    <div className={styles.guideContent}>
      <div className={styles.guideHead}>
        <h2 id={titleId} className={styles.guideTitle}>
          {t.guideTitle}
        </h2>
        <button
          type="button"
          className={styles.iconButton}
          aria-label={t.close}
          onClick={onClose}
        >
          <CloseIcon />
        </button>
      </div>
      <p className={styles.guideIntro}>{t.guideIntro}</p>
      <div className={styles.guideBody}>
        <MeasureFigure keys={keys} />
        <ol className={styles.guideTips}>
          {keys.map((key) => (
            <li key={key} className={styles.guideTip}>
              <strong>{t.labels[key]}</strong>
              <span>{t.tips[key]}</span>
            </li>
          ))}
        </ol>
      </div>
      <button
        ref={closeRef}
        type="button"
        className={styles.primary}
        onClick={onClose}
      >
        {t.guideClose}
      </button>
    </div>
  );
}
