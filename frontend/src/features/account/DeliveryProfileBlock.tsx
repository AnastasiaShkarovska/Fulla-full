import { useState, type FormEvent, type ReactNode } from "react";
import { ApiError } from "../../api/client";
import type { DeliveryProfile } from "../../api/types";
import { SubmitButton } from "../../shared/auth/FormMessage";
import auth from "../../shared/auth/AuthForm.module.css";
import {
  DeliveryFields,
  FieldGrid,
  RecipientFields,
} from "../../shared/delivery/DeliveryFields";
import {
  deliveryProfileBody,
  deliveryProfileErrors,
  deliveryText,
  deliveryValuesOf,
  EMPTY_DELIVERY,
  formatPhone,
  type DeliveryFieldErrors,
  type DeliveryValues,
} from "../../shared/delivery/deliveryForm";
import {
  useDeliveryProfile,
  useSaveDeliveryProfile,
} from "../../shared/delivery/deliveryProfileApi";
import { PencilIcon } from "../../shared/icons";
import { deliveryProfileTexts as t } from "../../shared/messages";
import styles from "./AccountPage.module.css";
import profileStyles from "./ProfileForms.module.css";

/**
 * «Дані для доставки» on /account?tab=details (GET / PUT /api/me/delivery-profile): filled
 * once, put into /checkout. Edited right in the card, with the fields of /checkout; whether it
 * is edited is the page's (?edit=delivery), so «+ Додати» of «Огляд» opens the form.
 */
export function DeliveryProfileBlock({
  initialBuyerName = "",
  editing,
  onEditing,
}: {
  /** The account's name: «Імʼя Прізвище» to start an empty form with. */
  initialBuyerName?: string;
  editing: boolean;
  onEditing: (editing: boolean) => void;
}) {
  const profile = useDeliveryProfile();
  const save = useSaveDeliveryProfile();
  // What was typed; null = nothing yet, the form shows the saved data.
  const [typed, setTyped] = useState<DeliveryValues | null>(null);
  const [errors, setErrors] = useState<DeliveryFieldErrors>({});
  const [formError, setFormError] = useState<string | null>(null);

  const start = profile.data
    ? deliveryValuesOf(profile.data)
    : startValues(initialBuyerName);
  // The form waits for the saved data (or a failed load), never opens blank over it.
  const ready = profile.data !== undefined || profile.isError;
  const values = editing && ready ? (typed ?? start) : null;

  const edit = (open: boolean) => {
    setTyped(null);
    setErrors({});
    setFormError(null);
    onEditing(open);
  };

  const update = (patch: Partial<DeliveryValues>) => {
    setTyped((current) => ({ ...(current ?? start), ...patch }));
    setErrors((current) => {
      const next = { ...current };
      for (const key of Object.keys(patch)) {
        delete next[key as keyof DeliveryValues];
      }
      return next;
    });
  };

  const submit = async () => {
    if (values === null) return;
    const found = deliveryProfileErrors(values);
    setErrors(found);
    setFormError(null);
    if (Object.keys(found).length > 0) return;
    try {
      await save.mutateAsync(deliveryProfileBody(values));
      edit(false);
    } catch (error) {
      // The typed data stays in the form.
      const fields =
        error instanceof ApiError ? (error.fields as DeliveryFieldErrors) : {};
      if (Object.keys(fields).length > 0) setErrors(fields);
      else setFormError(t.saveFailed);
    }
  };

  return (
    <DeliveryProfileSection
      profile={profile.data}
      // A real error only (network, 5xx): no profile yet is 204 → null, the empty state.
      loadFailed={profile.isError && profile.data === undefined}
      retrying={profile.isFetching}
      onRetry={() => void profile.refetch()}
      onEdit={() => edit(true)}
      editor={
        values === null ? null : (
          <DeliveryProfileEditor
            values={values}
            errors={errors}
            formError={formError}
            saving={save.isPending}
            update={update}
            onSave={() => void submit()}
            onCancel={() => edit(false)}
          />
        )
      }
    />
  );
}

/** An empty form: the account's name split into Імʼя and Прізвище, the rest blank. */
function startValues(buyerName: string): DeliveryValues {
  const [first = "", ...rest] = buyerName.trim().split(/\s+/);
  return { ...EMPTY_DELIVERY, firstName: first, lastName: rest.join(" ") };
}

/**
 * Hook-free markup of the block (rendered by the tests without a DOM): the editor when one is
 * given; else the saved data like «Особисті дані» (a muted label, the value under it) with
 * «Редагувати»; else the empty text with «Заповнити». Nothing while loading.
 */
export function DeliveryProfileSection({
  profile,
  loadFailed = false,
  retrying = false,
  onRetry = () => {},
  onEdit,
  editor = null,
}: {
  /** undefined = loading, null = nothing saved yet. */
  profile: DeliveryProfile | null | undefined;
  /** The load failed (network, server): the message, «Спробувати ще раз» and still «Заповнити». */
  loadFailed?: boolean;
  retrying?: boolean;
  onRetry?: () => void;
  onEdit: () => void;
  editor?: ReactNode;
}) {
  if (profile === undefined && !loadFailed) return null;
  // «✎ Редагувати» on the title row, only over the saved data (not over the form or the
  // empty state, which has its own «Заповнити»).
  const canEdit = editor === null && !loadFailed && Boolean(profile);
  return (
    <section className={styles.favorites} aria-labelledby="account-delivery">
      <div className={styles.cardHead}>
        <h2 id="account-delivery" className={styles.favoritesTitle}>
          {t.title}
        </h2>
        {canEdit && (
          <button
            type="button"
            className={styles.editLink}
            title={t.edit}
            onClick={onEdit}
          >
            <PencilIcon className={styles.editIcon} />
            <span>{t.edit}</span>
          </button>
        )}
      </div>
      {editor ??
        (loadFailed ? (
          <div className={styles.personalBody}>
            <p className={styles.error} role="alert">
              {t.loadFailed}
            </p>
            <div className={styles.deliveryActions}>
              <button
                type="button"
                className={styles.edit}
                disabled={retrying}
                onClick={onRetry}
              >
                {retrying ? t.retrying : t.retry}
              </button>
              {/* The data can be typed in even so: the save may well work. */}
              <button type="button" className={styles.edit} onClick={onEdit}>
                {t.fill}
              </button>
            </div>
          </div>
        ) : profile ? (
          <dl className={styles.personal}>
            <div>
              <dt>{t.recipientLabel}</dt>
              <dd>{`${profile.firstName} ${profile.lastName}`}</dd>
            </div>
            <div>
              <dt>{t.phoneLabel}</dt>
              <dd>{formatPhone(profile.phone)}</dd>
            </div>
            <div className={styles.wide}>
              <dt>{t.deliveryLabel}</dt>
              <dd>{deliveryText(profile)}</dd>
            </div>
          </dl>
        ) : (
          <div className={styles.personalBody}>
            <p className={styles.count}>{t.empty}</p>
            <button type="button" className={styles.edit} onClick={onEdit}>
              {t.fill}
            </button>
          </div>
        ))}
    </section>
  );
}

/** The form inside the block: the recipient and delivery fields of /checkout, «Зберегти» / «Скасувати». */
export function DeliveryProfileEditor({
  values,
  errors,
  formError,
  saving,
  update,
  onSave,
  onCancel,
}: {
  values: DeliveryValues;
  errors: DeliveryFieldErrors;
  formError: string | null;
  saving: boolean;
  update: (patch: Partial<DeliveryValues>) => void;
  onSave: () => void;
  onCancel: () => void;
}) {
  const onSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    onSave();
  };
  return (
    <form className={styles.deliveryForm} noValidate onSubmit={onSubmit}>
      <FieldGrid two>
        <RecipientFields values={values} errors={errors} update={update} />
      </FieldGrid>
      <DeliveryFields values={values} errors={errors} update={update} />
      {formError !== null && (
        <p className={auth.error} role="alert">
          {formError}
        </p>
      )}
      <div className={profileStyles.buttons}>
        <SubmitButton busy={saving} label={t.save} busyLabel={t.saving} />
        <button
          type="button"
          className={profileStyles.cancel}
          onClick={onCancel}
        >
          {t.cancel}
        </button>
      </div>
    </form>
  );
}
