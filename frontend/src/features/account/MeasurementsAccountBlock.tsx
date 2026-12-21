import { useState, type ReactNode } from "react";
import type { MeasurementValues, SavedMeasurements } from "../../api/types";
import { PencilIcon } from "../../shared/icons";
import { tailoringTexts as t } from "../../shared/messages";
import { MeasurementsForm } from "../../shared/tailoring/MeasurementsForm";
import { MEASUREMENTS, formatCm } from "../../shared/tailoring/measurements";
import {
  useDeleteMyMeasurements,
  useMyMeasurements,
  useSaveMyMeasurements,
} from "../../shared/tailoring/tailoringApi";
import { useCheckoutEnabled } from "../../shared/appConfig";
import styles from "./AccountPage.module.css";

export const MEASUREMENTS_SECTION_ID = "account-measurements-card";

const ALL_KEYS = MEASUREMENTS.map((m) => m.key);

/**
 * «Мої мірки» on /account (GET / PUT / DELETE /api/me/measurements, api.md §2.8): the
 * measurements the buyer last entered for «Під мої мірки»; seen, changed and deleted here.
 * Nothing while checkout is off (no tailoring then).
 */
export function MeasurementsAccountBlock() {
  const enabled = useCheckoutEnabled();
  const saved = useMyMeasurements();
  const save = useSaveMyMeasurements();
  const remove = useDeleteMyMeasurements();
  const [editing, setEditing] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  if (!enabled || saved.data === undefined) return null;
  return (
    <MeasurementsSection
      saved={saved.data}
      editing={editing}
      confirming={confirming}
      notice={notice}
      onEdit={() => {
        setNotice(null);
        setEditing(true);
      }}
      onAskDelete={() => setConfirming(true)}
      onCancelDelete={() => setConfirming(false)}
      onDelete={() =>
        remove.mutate(undefined, {
          onSuccess: () => {
            setConfirming(false);
            setNotice(t.myDeleted);
          },
        })
      }
      deleting={remove.isPending}
      editor={
        <MeasurementsForm
          keys={ALL_KEYS}
          allRequired={false}
          initial={saved.data.measurements}
          submitLabel={t.save}
          pendingLabel={t.saving}
          pending={save.isPending}
          error={save.error ?? undefined}
          onSubmit={({ measurements }) =>
            save.mutate(measurements, {
              onSuccess: () => {
                setEditing(false);
                setNotice(t.mySaved);
              },
            })
          }
          secondary={
            <button
              type="button"
              className={styles.edit}
              onClick={() => setEditing(false)}
            >
              {t.myCancel}
            </button>
          }
        />
      }
    />
  );
}

/** Whether anything is saved. */
export function hasMeasurements(
  values: MeasurementValues | undefined,
): boolean {
  return values !== undefined && Object.keys(values).length > 0;
}

/** Hook-free markup (the tests render it in node). */
export function MeasurementsSection({
  saved,
  editing,
  confirming,
  notice,
  deleting = false,
  onEdit,
  onAskDelete,
  onCancelDelete,
  onDelete,
  editor,
}: {
  saved: SavedMeasurements;
  editing: boolean;
  confirming: boolean;
  notice: string | null;
  deleting?: boolean;
  onEdit: () => void;
  onAskDelete: () => void;
  onCancelDelete: () => void;
  onDelete: () => void;
  editor: ReactNode;
}) {
  const any = hasMeasurements(saved.measurements);
  return (
    <section
      id={MEASUREMENTS_SECTION_ID}
      className={styles.favorites}
      aria-labelledby="account-measurements"
      data-my-measurements=""
    >
      <div className={styles.cardHead}>
        <h2 id="account-measurements" className={styles.favoritesTitle}>
          {t.myTitle}
        </h2>
        {any && !editing && (
          <button
            type="button"
            className={styles.editLink}
            title={t.myEdit}
            onClick={onEdit}
          >
            <PencilIcon className={styles.editIcon} />
            <span>{t.myEdit}</span>
          </button>
        )}
      </div>
      <p className={styles.count}>{t.myLead}</p>
      {notice !== null && (
        <p className={styles.count} role="status">
          {notice}
        </p>
      )}
      {editing ? (
        editor
      ) : any ? (
        <>
          <dl className={styles.personal}>
            {MEASUREMENTS.filter(
              (m) => saved.measurements[m.key] !== undefined,
            ).map((m) => (
              <div key={m.key}>
                <dt>{t.labels[m.key]}</dt>
                <dd>{`${formatCm(saved.measurements[m.key] ?? 0)} ${t.cm}`}</dd>
              </div>
            ))}
          </dl>
          <div className={styles.deliveryActions}>
            {confirming ? (
              <>
                <span className={styles.count}>{t.myDeleteConfirm}</span>
                <button
                  type="button"
                  className={styles.edit}
                  disabled={deleting}
                  onClick={onDelete}
                  data-delete-measurements=""
                >
                  {t.myDelete}
                </button>
                <button
                  type="button"
                  className={styles.edit}
                  onClick={onCancelDelete}
                >
                  {t.myCancel}
                </button>
              </>
            ) : (
              <button
                type="button"
                className={styles.edit}
                onClick={onAskDelete}
              >
                {t.myDelete}
              </button>
            )}
          </div>
        </>
      ) : (
        <div className={styles.personalBody}>
          <p className={styles.count}>{t.myEmpty}</p>
          <div className={styles.deliveryActions}>
            <button type="button" className={styles.edit} onClick={onEdit}>
              {t.myAdd}
            </button>
          </div>
        </div>
      )}
    </section>
  );
}
