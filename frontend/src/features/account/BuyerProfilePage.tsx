import { useState } from "react";
import { zodResolver } from "@hookform/resolvers/zod";
import { useForm, type Path, type UseFormSetError } from "react-hook-form";
import { Link } from "react-router";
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
  PASSWORD_MIN,
  buyerPasswordSchema,
  buyerProfileSchema,
  knownBirthYear,
  type BuyerPasswordForm,
  type BuyerProfileForm,
} from "../../shared/validation";
import {
  submitPassword,
  submitProfile,
  useChangePassword,
  useUpdateProfile,
  type FormErrorTexts,
} from "./profileApi";
import auth from "../../shared/auth/AuthForm.module.css";
import styles from "./BuyerProfilePage.module.css";

/**
 * /account/profile: «Особисті дані» and «Зміна пароля» (api.md §2.3). Reached only through
 * RequireBuyer, like /account. Sizes and other preferences live in «Мої вподобання», not here.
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
        <PasswordForm />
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

function PersonalDataForm({ buyer }: { buyer: BuyerMe }) {
  const update = useUpdateProfile();
  const [saved, setSaved] = useState(false);
  const {
    register,
    handleSubmit,
    setError,
    reset,
    formState: { errors, isSubmitting },
  } = useForm<BuyerProfileForm>({
    resolver: zodResolver(
      buyerProfileSchema({ email: buyer.email, phone: buyer.phone }),
    ),
    defaultValues: {
      name: buyer.name,
      email: buyer.email ?? "",
      phone: buyer.phone ?? "",
      birthYear: birthYearText(buyer.birthYear),
      currentPassword: "",
    },
  });

  async function onSubmit(form: BuyerProfileForm) {
    setSaved(false);
    const outcome = await submitProfile(form, update.mutateAsync);
    if (!outcome.ok) {
      showErrors(
        outcome.errors,
        ["name", "email", "phone", "birthYear", "currentPassword"] as const,
        setError,
      );
      return;
    }
    const me = outcome.value;
    reset({
      name: me.name,
      email: me.email ?? "",
      phone: me.phone ?? "",
      birthYear: birthYearText(me.birthYear),
      currentPassword: "",
    });
    setSaved(true);
  }

  const nameError = errors.name?.message;
  const emailError = errors.email?.message;
  const phoneError = errors.phone?.message;
  const birthYearError = errors.birthYear?.message;
  const passwordError = errors.currentPassword?.message;

  return (
    <section className={auth.card} aria-labelledby="profile-data-title">
      <h2 id="profile-data-title" className={styles.sectionTitle}>
        {t.personalTitle}
      </h2>
      <form
        className={auth.form}
        onSubmit={handleSubmit(onSubmit)}
        onChange={() => setSaved(false)}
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
          <label htmlFor="profile-birth-year">{t.birthYearLabel}</label>
          {/* type="text" + inputMode="numeric": no spinner and no wheel changes; digits only. */}
          <input
            id="profile-birth-year"
            type="text"
            inputMode="numeric"
            autoComplete="bday-year"
            maxLength={4}
            aria-invalid={birthYearError ? true : undefined}
            aria-describedby={describedBy(
              "profile-birth-year-hint",
              birthYearError && "profile-birth-year-error",
            )}
            {...register("birthYear")}
          />
          <p id="profile-birth-year-hint" className={auth.hint}>
            {t.birthYearHint}
          </p>
          <FieldError id="profile-birth-year-error" message={birthYearError} />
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
    </section>
  );
}

function PasswordForm() {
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
      <h2 id="profile-password-title" className={styles.sectionTitle}>
        {t.passwordTitle}
      </h2>
      <form
        className={auth.form}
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
    </section>
  );
}

/** The saved birth year in the form: "" when there is none (or the server didn't send one). */
function birthYearText(value: unknown): string {
  const year = knownBirthYear(value);
  return year === null ? "" : String(year);
}
