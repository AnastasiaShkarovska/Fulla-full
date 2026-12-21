import { useEffect, useId, useRef, type ReactNode } from "react";
import type { PublicTailoring } from "../../api/types";
import { CloseIcon, ScissorsIcon } from "../icons";
import { tailoringTexts as t } from "../messages";
import { handleCancelEvent, isBackdropClick, openModal } from "../modalControl";
import { formatPrice } from "../price";
import { useMediaQuery } from "../useMediaQuery";
import { useAddToCart } from "../cart/cartApi";
import { MeasurementsForm } from "./MeasurementsForm";
import {
  useIsBuyer,
  useMyMeasurements,
  useSaveMyMeasurements,
} from "./tailoringApi";
import styles from "./Tailoring.module.css";

/** On a phone the panel is a side sheet (in the top layer, so the card's transforms don't matter). */
export const TAILOR_SHEET_QUERY = "(max-width: 767px)";

/** «Пошиття під твої мірки · +500 грн · 7–14 днів». */
export function tailoringTitle(tailoring: PublicTailoring): string {
  return t.panelTitle(
    t.surcharge(formatPrice(tailoring.surchargeUah)),
    tailoring.leadTimeMinDays,
    tailoring.leadTimeMaxDays,
  );
}

/**
 * The last tile of «ОБЕРІТЬ РОЗМІР»: ✂ «Під мої мірки», a dashed gold frame and cherry text,
 * the same size as the sizes; chosen = a solid cherry frame. Part of the size group (aria-pressed).
 */
export function TailorTile({
  selected,
  onChoose,
  compact = false,
}: {
  selected: boolean;
  onChoose: () => void;
  compact?: boolean;
}) {
  return (
    <button
      type="button"
      className={`${styles.tile} ${compact ? styles.tileCompact : ""}`}
      aria-pressed={selected}
      aria-label={t.tileLabel}
      data-tailor-tile=""
      data-selected={selected}
      onClick={(event) => {
        event.stopPropagation();
        onChoose();
      }}
    >
      <ScissorsIcon className={styles.tileIcon} aria-hidden="true" />
      <span>{t.tile}</span>
    </button>
  );
}

/**
 * The panel under the sizes once «Під мої мірки» is chosen (a side sheet on a phone): the
 * title with the surcharge and the days, «Як правильно виміряти», a field per measurement the
 * brand asks, «Коментар для бренду», the saved measurements filled in, «Зберегти мірки в
 * профілі» (a logged-in buyer, on by default) and «Додати в кошик» — no size needed.
 */
export function TailoringPanel({
  tailoring,
  panelId,
  onClose,
  onAdded,
}: {
  tailoring: PublicTailoring;
  panelId: string;
  onClose: () => void;
  onAdded: () => void;
}) {
  const sheet = useMediaQuery(TAILOR_SHEET_QUERY);
  const isBuyer = useIsBuyer();
  const saved = useMyMeasurements();
  const add = useAddToCart();
  const saveProfile = useSaveMyMeasurements();

  // The saved measurements fill the fields once they are known (a guest has none).
  const waiting = isBuyer && saved.isPending && saved.fetchStatus !== "idle";
  const savedValues = saved.data?.measurements;

  const body = waiting ? null : (
    <TailoringPanelBody
      tailoring={tailoring}
      saved={savedValues}
      isBuyer={isBuyer}
      pending={add.isPending}
      error={add.error ?? undefined}
      onSubmit={({ measurements, comment, saveToProfile }) =>
        add.mutate(
          {
            variantId: tailoring.variantId,
            measured: {
              measurements,
              measurementComment: comment === "" ? undefined : comment,
            },
          },
          {
            onSuccess: () => {
              if (saveToProfile) {
                saveProfile.mutate({ ...savedValues, ...measurements });
              }
              onAdded();
            },
          },
        )
      }
    />
  );

  if (sheet) {
    return (
      <TailoringSheet
        panelId={panelId}
        title={tailoringTitle(tailoring)}
        onClose={onClose}
      >
        {body}
      </TailoringSheet>
    );
  }
  return (
    <section
      id={panelId}
      className={styles.panel}
      aria-label={tailoringTitle(tailoring)}
      data-tailor-panel=""
      data-no-flip=""
      data-no-swipe=""
      onClick={(event) => event.stopPropagation()}
      onPointerDown={(event) => event.stopPropagation()}
      onKeyDown={(event) => event.stopPropagation()}
    >
      <PanelHead title={tailoringTitle(tailoring)} onClose={onClose} />
      {body}
    </section>
  );
}

/** The panel's form, without queries (the tests render it with fakes). */
export function TailoringPanelBody({
  tailoring,
  saved,
  isBuyer,
  pending,
  error,
  onSubmit,
}: {
  tailoring: PublicTailoring;
  saved: Parameters<typeof MeasurementsForm>[0]["saved"];
  isBuyer: boolean;
  pending: boolean;
  error?: unknown;
  onSubmit: Parameters<typeof MeasurementsForm>[0]["onSubmit"];
}) {
  return (
    <MeasurementsForm
      keys={tailoring.requiredMeasurements}
      saved={saved}
      withComment
      withGuide
      offerSave={isBuyer}
      submitLabel={t.add}
      pendingLabel={t.adding}
      pending={pending}
      error={error}
      onSubmit={onSubmit}
    />
  );
}

function PanelHead({
  title,
  titleId,
  onClose,
}: {
  title: string;
  titleId?: string;
  onClose: () => void;
}) {
  return (
    <div className={styles.panelHead}>
      <h3 id={titleId} className={styles.panelTitle}>
        <ScissorsIcon className={styles.panelIcon} aria-hidden="true" />
        {title}
      </h3>
      <button
        type="button"
        className={styles.iconButton}
        aria-label={t.close}
        onClick={(event) => {
          event.stopPropagation();
          onClose();
        }}
      >
        <CloseIcon />
      </button>
    </div>
  );
}

/** A phone: the same panel as a sheet from the right (native modal dialog: focus, Esc). */
function TailoringSheet({
  panelId,
  title,
  onClose,
  children,
}: {
  panelId: string;
  title: string;
  onClose: () => void;
  children: ReactNode;
}) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  useEffect(() => {
    const dialog = dialogRef.current;
    if (dialog === null) return;
    const opener =
      document.activeElement instanceof HTMLElement
        ? document.activeElement
        : null;
    return openModal(dialog, opener, dialog.querySelector("input"));
  }, []);
  return (
    <dialog
      ref={dialogRef}
      id={panelId}
      className={`${styles.panel} ${styles.sheet}`}
      aria-labelledby={titleId}
      data-tailor-panel=""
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
      <PanelHead title={title} titleId={titleId} onClose={onClose} />
      {children}
    </dialog>
  );
}
