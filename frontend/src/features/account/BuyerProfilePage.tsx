import { useEffect, useState, type BaseSyntheticEvent } from "react";
import { zodResolver } from "@hookform/resolvers/zod";
import { useForm, type Path, type UseFormSetError } from "react-hook-form";
import { Link, useNavigate } from "react-router";
import type { BuyerMe } from "../../api/types";
import {
  FieldError,
  LiveMessage,
  SubmitButton,
  describedBy,
} from "../../shared/auth/FormMessage";
import { PasswordInput } from "../../shared/auth/PasswordInput";
import { useBuyerSession } from "../../shared/buyerSession";
import { useDocumentTitle } from "../../shared/documentTitle";
import {
  buyerAuthTexts,
  buyerProfileTexts as t,
} from "../../shared/messages.uk";
import {
  BIRTH_DATE_MIN,
  PASSWORD_MIN,
  buyerPasswordSchema,
  buyerProfileSchema,
  todayIso,
  type BuyerPasswordForm,
  type BuyerProfileForm,
} from "../../shared/validation";
import { forgotPasswordPath } from "../buyer-auth/loginTabs";
import {
  errorSummary,
  hasProfileChanges,
  profileFormValues,
  submitPassword,
  submitProfile,
  useChangePassword,
  useUpdateProfile,
  whileSaving,
  type FormErrorTexts,
} from "./profileApi";
import auth from "../../shared/auth/AuthForm.module.css";
import styles from "./BuyerProfilePage.module.css";

/**
 * /account/profile: «Особисті дані» and the collapsed «Змінити пароль» (api.md §2.3). Reached
 * only through RequireBuyer, like /account. Sizes and other preferences live in «Мої
 * вподобання», not here.
 */
export function BuyerProfilePage() {
  useDocumentTitle(t.editPageTitle);
  const { buyer } = useBuyerSession();
  if (buyer === null) return null;
  return <BuyerProfileView buyer={buyer} />;
}

/** The two forms for this buyer (rendered by the tests on the server, no DOM). */
export function BuyerProfileView({ buyer }: { buyer: BuyerMe }) {
  return (
    <div className={auth.page}>
      <h1 className={`${auth.title} ${auth.titleCentered}`}>{t.editTitle}</h1>
      <div className={styles.cards}>
        <PersonalDataForm buyer={buyer} />
        <PasswordForm email={buyer.email} />
      </div>
    </div>
  );
}

/** Puts the server's texts under the fields; focus goes to the first of `order` that has one. */
function showErrors<
  Form extends Record<string, unknown>,
  Field extends Path<Form>,
>(
  errors: FormErrorTexts<Field>,
  order: readonly Field[],
  setError: UseFormSetError<Form>,
) {
  const first = order.find((field) => errors.fields[field] !== undefined);
  for (const field of order) {
    const message = errors.fields[field];
    if (message !== undefined) {
      setError(field, { message }, { shouldFocus: field === first });
    }
  }
  if (errors.form) setError("root", { message: errors.form });
}

/** The fields of «Особисті дані» in form order (the first with an error gets the focus). */
const PROFILE_FIELDS = [
  "name",
  "email",
  "phone",
  "birthDate",
  "currentPassword",
] as const;

/** How long «Збережено» stays before the cabinet opens with the new data. */
const SAVED_PAUSE_MS = 1200;

function PersonalDataForm({ buyer }: { buyer: BuyerMe }) {
  const update = useUpdateProfile();
  const navigate = useNavigate();
  // Our own flag, cleared in `finally` (whileSaving): «Зберігаємо…» never outlives the request.
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);
  /** The server's answer as one line over the buttons. */
  const [serverError, setServerError] = useState<string | null>(null);
  const {
    register,
    handleSubmit,
    setError,
    watch,
    formState: { errors },
  } = useForm<BuyerProfileForm>({
    resolver: zodResolver(
      buyerProfileSchema({ email: buyer.email, phone: buyer.phone }),
    ),
    defaultValues: profileFormValues(buyer),
  });
  // Nothing changed: «Зберегти» is disabled and no request is sent.
  const changed = hasProfileChanges(buyer, watch());

  // After «Збережено»: back to the cabinet, which already shows the saved data (the cache was
  // replaced by the answer).
  useEffect(() => {
    if (!saved) return;
    const timer = setTimeout(() => navigate("/account"), SAVED_PAUSE_MS);
    return () => clearTimeout(timer);
  }, [saved, navigate]);

  async function onSubmit(form: BuyerProfileForm, event?: BaseSyntheticEvent) {
    setSaved(false);
    setServerError(null);
    // A date typed only in part («31.02.» or a day without the year): the browser gives the
    // field an empty value, which would silently clear the date. Say so instead.
    if (birthDateBadInput(event)) {
      setError(
        "birthDate",
        { message: t.birthDateInvalid },
        { shouldFocus: true },
      );
      return;
    }
    if (!hasProfileChanges(buyer, form)) return;
    const outcome = await whileSaving(setSaving, () =>
      submitProfile(form, update.mutateAsync),
    );
    if (!outcome.ok) {
      showErrors(outcome.errors, PROFILE_FIELDS, setError);
      setServerError(errorSummary(outcome.errors, PROFILE_FIELDS));
      return;
    }
    setSaved(true);
  }

  const nameError = errors.name?.message;
  const emailError = errors.email?.message;
  const phoneError = errors.phone?.message;
  const birthDateError = errors.birthDate?.message;
  const passwordError = errors.currentPassword?.message;

  return (
    <section className={auth.card} aria-labelledby="profile-data-title">
      <h2 id="profile-data-title" className={styles.sectionTitle}>
        {t.personalTitle}
      </h2>
      <form
        className={auth.form}
        onSubmit={handleSubmit(onSubmit)}
        onChange={() => setServerError(null)}
        noValidate
      >
        <div className={auth.field}>
          <label htmlFor="profile-name">{t.nameLabel}</label>
          <input
            id="profile-name"
            type="text"
            autoComplete="given-name"
            aria-invalid={nameError ? true : undefined}
            aria-describedby={describedBy(nameError && "profile-name-error")}
            {...register("name")}
          />
          <FieldError id="profile-name-error" message={nameError} />
        </div>
        <div className={auth.field}>
          <label htmlFor="profile-email">{t.emailLabel}</label>
          <input
            id="profile-email"
            type="email"
            inputMode="email"
            autoComplete="email"
            autoCapitalize="none"
            spellCheck={false}
            aria-invalid={emailError ? true : undefined}
            aria-describedby={describedBy(emailError && "profile-email-error")}
            {...register("email")}
          />
          <FieldError id="profile-email-error" message={emailError} />
        </div>
        <div className={auth.field}>
          <label htmlFor="profile-phone">{t.phoneLabel}</label>
          <input
            id="profile-phone"
            type="tel"
            inputMode="tel"
            autoComplete="tel"
            aria-invalid={phoneError ? true : undefined}
            aria-describedby={describedBy(phoneError && "profile-phone-error")}
            {...register("phone")}
          />
          <FieldError id="profile-phone-error" message={phoneError} />
        </div>
        <div className={auth.field}>
          <label htmlFor="profile-birth-date">{t.birthDateLabel}</label>
          {/* The native date field (ADR-0027): typed on a keyboard or picked in the calendar;
              a phone opens its own date picker. Its value is always "YYYY-MM-DD" or "". */}
          <input
            id="profile-birth-date"
            type="date"
            className={styles.dateInput}
            autoComplete="bday"
            min={BIRTH_DATE_MIN}
            max={todayIso()}
            aria-invalid={birthDateError ? true : undefined}
            aria-describedby={describedBy(
              "profile-birth-date-hint",
              birthDateError && "profile-birth-date-error",
            )}
            {...register("birthDate")}
          />
          <p id="profile-birth-date-hint" className={auth.hint}>
            {t.birthDateHint}
          </p>
          <FieldError id="profile-birth-date-error" message={birthDateError} />
        </div>
        <div className={auth.field}>
          <label htmlFor="profile-current-password">{t.currentPassword}</label>
          <PasswordInput
            id="profile-current-password"
            autoComplete="current-password"
            aria-invalid={passwordError ? true : undefined}
            aria-describedby={describedBy(
              "profile-current-password-hint",
              passwordError && "profile-current-password-error",
            )}
            {...register("currentPassword")}
          />
          <p id="profile-current-password-hint" className={auth.hint}>
            {t.currentPasswordHint}
          </p>
          <FieldError
            id="profile-current-password-error"
            message={passwordError}
          />
          <ForgotCurrentPassword email={buyer.email} />
        </div>
        <div className={auth.actions}>
          {/* The server's error over the buttons, never silent. */}
          <LiveMessage role="alert" className={auth.error}>
            {serverError ?? errors.root?.message ?? null}
          </LiveMessage>
          <div className={styles.buttons}>
            <SubmitButton
              busy={saving}
              disabled={!changed || saved}
              label={t.save}
              busyLabel={t.saving}
              tone="gold"
            />
            <Link to="/account" className={styles.cancel}>
              {t.cancel}
            </Link>
          </div>
          <LiveMessage role="status" className={auth.success}>
            {saved ? t.saved : null}
          </LiveMessage>
        </div>
      </form>
    </section>
  );
}

/**
 * «Забули поточний пароль?»: to /forgot-password with the buyer's email filled in (ADR-0026); a
 * phone-only account opens it empty.
 */
function ForgotCurrentPassword({ email }: { email: string | null }) {
  return (
    <p className={styles.forgot}>
      <Link
        to={forgotPasswordPath("buyer", email)}
        className={styles.forgotLink}
      >
        {t.forgotCurrentPassword}
      </Link>
    </p>
  );
}

/**
 * «Змінити пароль»: a block collapsed by default (<details>: the browser opens and closes it
 * with the mouse, Enter or Space and tells screen readers whether it is open).
 */
function PasswordForm({ email }: { email: string | null }) {
  const change = useChangePassword();
  const [saved, setSaved] = useState(false);
  const {
    register,
    handleSubmit,
    setError,
    reset,
    formState: { errors, isSubmitting },
  } = useForm<BuyerPasswordForm>({
    resolver: zodResolver(buyerPasswordSchema),
    defaultValues: {
      currentPassword: "",
      newPassword: "",
      confirmPassword: "",
    },
  });

  async function onSubmit(form: BuyerPasswordForm) {
    setSaved(false);
    const outcome = await submitPassword(form, change.mutateAsync);
    if (!outcome.ok) {
      showErrors(
        outcome.errors,
        ["currentPassword", "newPassword"] as const,
        setError,
      );
      return;
    }
    reset();
    setSaved(true);
  }

  const currentError = errors.currentPassword?.message;
  const newError = errors.newPassword?.message;
  const confirmError = errors.confirmPassword?.message;

  return (
    <section className={auth.card} aria-labelledby="profile-password-title">
      <details className={styles.passwordBlock}>
        <summary className={styles.passwordSummary}>
          <h2 id="profile-password-title" className={styles.sectionTitle}>
            {t.passwordTitle}
          </h2>
        </summary>
        <form
          className={`${auth.form} ${styles.passwordForm}`}
          onSubmit={handleSubmit(onSubmit)}
          onChange={() => setSaved(false)}
          noValidate
        >
          <div className={auth.field}>
            <label htmlFor="password-current">{t.currentPassword}</label>
            <PasswordInput
              id="password-current"
              autoComplete="current-password"
              aria-invalid={currentError ? true : undefined}
              aria-describedby={describedBy(
                currentError && "password-current-error",
              )}
              {...register("currentPassword")}
            />
            <FieldError id="password-current-error" message={currentError} />
            <ForgotCurrentPassword email={email} />
          </div>
          <div className={auth.field}>
            <label htmlFor="password-new">{t.newPassword}</label>
            <PasswordInput
              id="password-new"
              autoComplete="new-password"
              aria-invalid={newError ? true : undefined}
              aria-describedby={describedBy(
                "password-new-hint",
                newError && "password-new-error",
              )}
              {...register("newPassword")}
            />
            <p id="password-new-hint" className={auth.hint}>
              {buyerAuthTexts.passwordHint(PASSWORD_MIN)}
            </p>
            <FieldError id="password-new-error" message={newError} />
          </div>
          <div className={auth.field}>
            <label htmlFor="password-confirm">{t.confirmNewPassword}</label>
            <PasswordInput
              id="password-confirm"
              autoComplete="new-password"
              aria-invalid={confirmError ? true : undefined}
              aria-describedby={describedBy(
                confirmError && "password-confirm-error",
              )}
              {...register("confirmPassword")}
            />
            <FieldError id="password-confirm-error" message={confirmError} />
          </div>
          <div className={auth.actions}>
            <div className={styles.buttons}>
              <SubmitButton
                busy={isSubmitting}
                label={t.save}
                busyLabel={t.saving}
                tone="gold"
              />
              <Link to="/account" className={styles.cancel}>
                {t.cancel}
              </Link>
            </div>
            <LiveMessage role="alert" className={auth.error}>
              {errors.root?.message ?? null}
            </LiveMessage>
            <LiveMessage role="status" className={auth.success}>
              {saved ? t.saved : null}
            </LiveMessage>
          </div>
        </form>
      </details>
    </section>
  );
}

/** The date field of the submitted form holds text that is not a whole date (validity.badInput). */
function birthDateBadInput(event?: BaseSyntheticEvent): boolean {
  const form = event?.target;
  if (!(form instanceof HTMLFormElement)) return false;
  const field = form.elements.namedItem("birthDate");
  return field instanceof HTMLInputElement && field.validity.badInput;
}
