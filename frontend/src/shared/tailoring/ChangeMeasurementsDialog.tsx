import { useEffect, useId, useRef, type RefObject } from "react";
import type { CartLine, MeasurementKey } from "../../api/types";
import { CloseIcon } from "../icons";
import { tailoringTexts as t } from "../messages";
import { handleCancelEvent, isBackdropClick, openModal } from "../modalControl";
import { useSetCartMeasurements } from "../cart/cartApi";
import { MeasurementsForm } from "./MeasurementsForm";
import { MEASUREMENTS } from "./measurements";
import {
  useIsBuyer,
  useMyMeasurements,
  useSaveMyMeasurements,
} from "./tailoringApi";
import styles from "./Tailoring.module.css";

/** The fields of a line «під мірки»: what the brand asks now, else what the line holds. */
export function lineMeasurementKeys(line: CartLine): MeasurementKey[] {
  if (
    line.requiredMeasurements !== undefined &&
    line.requiredMeasurements.length > 0
  ) {
    return line.requiredMeasurements;
  }
  return MEASUREMENTS.map((m) => m.key).filter(
    (key) => line.measurements?.[key] !== undefined,
  );
}

/**
 * «Змінити» of a cart line «під мірки»: its measurements and comment in a window (the same
 * fields as on the card); «Зберегти мірки» replaces them (PATCH), the quantity stays.
 */
export function ChangeMeasurementsDialog({
  line,
  opener,
  onClose,
}: {
  line: CartLine;
  opener: RefObject<HTMLElement | null>;
  onClose: () => void;
}) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  const change = useSetCartMeasurements();
  const isBuyer = useIsBuyer();
  const saved = useMyMeasurements().data?.measurements;
  const saveProfile = useSaveMyMeasurements();

  useEffect(() => {
    const dialog = dialogRef.current;
    if (dialog === null) return;
    return openModal(dialog, opener.current, dialog.querySelector("input"));
  }, [opener]);

  return (
    <dialog
      ref={dialogRef}
      className={styles.guide}
      aria-labelledby={titleId}
      data-tailor-change=""
      onCancel={(event) => handleCancelEvent(event, onClose)}
      onClick={(event) => {
        if (isBackdropClick(event)) onClose();
      }}
    >
      <div className={styles.guideContent}>
        <div className={styles.guideHead}>
          <h2 id={titleId} className={styles.guideTitle}>
            {t.changeTitle}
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
        <MeasurementsForm
          keys={lineMeasurementKeys(line)}
          initial={line.measurements}
          initialComment={line.measurementComment ?? ""}
          saved={saved}
          withComment
          withGuide
          offerSave={isBuyer}
          submitLabel={t.save}
          pendingLabel={t.saving}
          pending={change.isPending}
          error={change.error ?? undefined}
          onSubmit={({ measurements, comment, saveToProfile }) =>
            change.mutate(
              {
                variantId: line.variantId,
                quantity: line.quantity,
                measured: {
                  measurements,
                  measurementComment: comment === "" ? undefined : comment,
                },
              },
              {
                onSuccess: () => {
                  if (saveToProfile) {
                    saveProfile.mutate({ ...saved, ...measurements });
                  }
                  onClose();
                },
              },
            )
          }
        />
      </div>
    </dialog>
  );
}
