import { useEffect, useRef, useState } from "react";
import { zodResolver } from "@hookform/resolvers/zod";
import { useForm } from "react-hook-form";
import { Link, useNavigate, useSearchParams } from "react-router";
import type { ErrorCode } from "../../api/types";
import {
  FieldError,
  LiveMessage,
  SubmitButton,
  describedBy,
} from "../../shared/auth/FormMessage";
import { PasswordInput } from "../../shared/auth/PasswordInput";
import { errorCodeOf, errorMessage } from "../../shared/errors";
import {
  buyerAuthTexts,
  forgotPasswordTexts as t,
  messages,
} from "../../shared/messages.uk";
import {
  PASSWORD_MIN,
  forgotPasswordSchemas,
  resetPasswordSchema,
  type ForgotPasswordForm,
  type ResetPasswordForm,
} from "../../shared/validation";
import {
  loginPath,
  parseResetEmail,
  parseResetFor,
  type LoginTab,
} from "./loginTabs";
import {
  useConfirmPasswordReset,
  useRequestPasswordReset,
  type PasswordResetResult,
} from "./passwordReset";
import styles from "../../shared/auth/AuthForm.module.css";

/** Where the buyer goes after the reset: /login with «Пароль змінено…». */
export const PASSWORD_CHANGED_PATH = "/login?reset=done";

/** Where the page is: the email form, the brand stub, or the buyer's code step. */
export type ForgotStep =
  | { step: "email" }
  | { step: "soon" }
  | { step: "code"; email: string; demoCode: string | null };

/** The new password with the code: sent by the page, throws the API error if it fails. */
export type ConfirmReset = (body: {
  email: string;
  code: string;
  newPassword: string;
}) => Promise<void>;

/**
 * /forgot-password?for=buyer|brand[&email=…]: «Забули пароль?» from /login and «Забули поточний
 * пароль?» from /account/profile (which fills in the email). A buyer asks for a 6-digit code
 * (POST /api/buyer/password-reset/request) and, on the same page, enters it with the new password
 * (POST /api/buyer/password-reset/confirm); then /login says «Пароль змінено…». DEMO: no email is
 * sent, the page shows the code. For a brand it is still a stub, no request goes to the server.
 * Gold buttons, like the other buyer forms.
 */
export function ForgotPasswordPage() {
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();
  const confirm = useConfirmPasswordReset();
  const [step, setStep] = useState<ForgotStep>({ step: "email" });

  return (
    <ForgotPasswordCard
      audience={parseResetFor(searchParams)}
      initialEmail={parseResetEmail(searchParams)}
      step={step}
      onSent={(result, email) =>
        setStep(
          result.status === "soon"
            ? { step: "soon" }
            : { step: "code", email, demoCode: result.demoCode },
        )
      }
      onConfirm={async (body) => {
        await confirm.mutateAsync(body);
        navigate(PASSWORD_CHANGED_PATH, { replace: true });
      }}
      onRequestAgain={() => setStep({ step: "email" })}
    />
  );
}

/** The page body for each step. */
export function ForgotPasswordCard({
  audience,
  initialEmail = "",
  step,
  onSent,
  onConfirm,
  onRequestAgain,
}: {
  audience: LoginTab;
  /** Filled in from /account/profile (`?email=`). */
  initialEmail?: string;
  step: ForgotStep;
  onSent: (result: PasswordResetResult, email: string) => void;
  onConfirm: ConfirmReset;
  onRequestAgain: () => void;
}) {
  return (
    <div className={styles.page}>
      <h1 className={`${styles.title} ${styles.titleCentered}`}>{t.title}</h1>
      <div className={styles.card}>
        {/* One live region for the whole card: it exists before «Надіслати», so the answer
            (and the DEMO code) is announced when it appears. */}
        <div role="status" className={styles.statusRegion}>
          {step.step === "soon" && (
            <p className={styles.sentMessage}>{t.sent}</p>
          )}
          {step.step === "code" && (
            <>
              <p className={styles.sentMessage}>{t.buyerSent}</p>
              {step.demoCode !== null && (
                <p className={styles.demoNotice}>{t.demoCode(step.demoCode)}</p>
              )}
            </>
          )}
        </div>
        {step.step === "soon" && <PasswordResetSent audience={audience} />}
        {step.step === "code" && (
          <ResetCodeFormView
            email={step.email}
            onConfirm={onConfirm}
            onRequestAgain={onRequestAgain}
          />
        )}
        {step.step === "email" && (
          <ForgotPasswordFormView
            audience={audience}
            initialEmail={initialEmail}
            onSent={onSent}
          />
        )}
      </div>
    </div>
  );
}

/**
 * Brand, after «Надіслати»: the way back to the login tab. It takes the focus, since the button
 * that had it is gone.
 */
function PasswordResetSent({ audience }: { audience: LoginTab }) {
  const ref = useRef<HTMLAnchorElement>(null);
  useEffect(() => ref.current?.focus(), []);
  return (
    <Link ref={ref} to={loginPath(audience)} className={styles.linkButtonGold}>
      {t.backToLogin}
    </Link>
  );
}

function ForgotPasswordFormView({
  audience,
  initialEmail,
  onSent,
}: {
  audience: LoginTab;
  initialEmail: string;
  onSent: (result: PasswordResetResult, email: string) => void;
}) {
  const requestReset = useRequestPasswordReset();
  const isBuyer = audience === "buyer";
  const {
    register,
    handleSubmit,
    setError,
    formState: { errors, isSubmitting },
  } = useForm<ForgotPasswordForm>({
    resolver: zodResolver(forgotPasswordSchemas[audience]),
    defaultValues: { login: initialEmail },
  });

  async function onSubmit({ login }: ForgotPasswordForm) {
    try {
      onSent(await requestReset.mutateAsync({ for: audience, login }), login);
    } catch (error) {
      // Only a real request can fail; the entered value stays in the field.
      setError("root", { message: errorMessage(error) });
    }
  }

  const loginError = errors.login?.message;

  return (
    <>
      <p id="forgot-intro" className={styles.intro}>
        {t.intro}
      </p>
      <form
        className={styles.form}
        onSubmit={handleSubmit(onSubmit)}
        noValidate
      >
        <div className={styles.field}>
          <label htmlFor="forgot-login">{t.emailLabel}</label>
          <input
            id="forgot-login"
            type="email"
            inputMode="email"
            autoComplete="email"
            autoCapitalize="none"
            spellCheck={false}
            aria-invalid={loginError ? true : undefined}
            aria-describedby={describedBy(
              "forgot-intro",
              isBuyer && "forgot-email-only",
              loginError && "forgot-login-error",
            )}
            {...register("login")}
          />
          {isBuyer && (
            <p id="forgot-email-only" className={styles.hint}>
              {t.buyerEmailOnly}
            </p>
          )}
          <FieldError id="forgot-login-error" message={loginError} />
        </div>
        <div className={styles.actions}>
          <SubmitButton
            busy={isSubmitting}
            label={t.submit}
            busyLabel={t.submitting}
            tone="gold"
          />
          <LiveMessage role="alert" className={styles.error}>
            {errors.root?.message ?? null}
          </LiveMessage>
        </div>
      </form>
      <p className={styles.footer}>
        <Link to={loginPath(audience)}>{t.backToLogin}</Link>
      </p>
    </>
  );
}

/** Step 2 (buyer): «Код», «Новий пароль», «Повторіть пароль» → «Змінити пароль». */
function ResetCodeFormView({
  email,
  onConfirm,
  onRequestAgain,
}: {
  email: string;
  onConfirm: ConfirmReset;
  onRequestAgain: () => void;
}) {
  const {
    register,
    handleSubmit,
    setError,
    formState: { errors, isSubmitting },
  } = useForm<ResetPasswordForm>({
    resolver: zodResolver(resetPasswordSchema),
    defaultValues: { code: "", newPassword: "", confirmPassword: "" },
  });

  async function submit({ code, newPassword }: ResetPasswordForm) {
    try {
      await onConfirm({ email, code, newPassword });
    } catch (error) {
      // The entered values stay in the fields.
      const shown = resetError(error);
      if (shown.field === "root")
        setError("root", { type: shown.code, message: shown.message });
      else
        setError(
          shown.field,
          { message: shown.message },
          { shouldFocus: true },
        );
    }
  }

  const codeError = errors.code?.message;
  const newError = errors.newPassword?.message;
  const confirmError = errors.confirmPassword?.message;

  return (
    <>
      <form className={styles.form} onSubmit={handleSubmit(submit)} noValidate>
        <div className={styles.field}>
          <label htmlFor="reset-code">{t.codeLabel}</label>
          <input
            id="reset-code"
            type="text"
            inputMode="numeric"
            autoComplete="one-time-code"
            maxLength={6}
            aria-invalid={codeError ? true : undefined}
            aria-describedby={describedBy(codeError && "reset-code-error")}
            {...register("code")}
          />
          <FieldError id="reset-code-error" message={codeError} />
        </div>
        <div className={styles.field}>
          <label htmlFor="reset-new">{t.newPassword}</label>
          <PasswordInput
            id="reset-new"
            autoComplete="new-password"
            aria-invalid={newError ? true : undefined}
            aria-describedby={describedBy(
              "reset-new-hint",
              newError && "reset-new-error",
            )}
            {...register("newPassword")}
          />
          <p id="reset-new-hint" className={styles.hint}>
            {buyerAuthTexts.passwordHint(PASSWORD_MIN)}
          </p>
          <FieldError id="reset-new-error" message={newError} />
        </div>
        <div className={styles.field}>
          <label htmlFor="reset-confirm">{t.confirmNewPassword}</label>
          <PasswordInput
            id="reset-confirm"
            autoComplete="new-password"
            aria-invalid={confirmError ? true : undefined}
            aria-describedby={describedBy(
              confirmError && "reset-confirm-error",
            )}
            {...register("confirmPassword")}
          />
          <FieldError id="reset-confirm-error" message={confirmError} />
        </div>
        <div className={styles.actions}>
          <SubmitButton
            busy={isSubmitting}
            label={t.confirmSubmit}
            busyLabel={t.confirmSubmitting}
            tone="gold"
          />
          <LiveMessage role="alert" className={styles.error}>
            {errors.root?.message ?? null}
          </LiveMessage>
        </div>
      </form>
      <p className={styles.footer}>
        <button
          type="button"
          className={styles.textButton}
          onClick={onRequestAgain}
        >
          {t.requestAgain}
        </button>
      </p>
    </>
  );
}

/**
 * Where a failed confirm is shown: a wrong or dead code under «Код», PASSWORD_TOO_SHORT under
 * «Новий пароль»; 429 and no connection once under the button.
 */
export function resetError(error: unknown): {
  field: "code" | "newPassword" | "root";
  code: ErrorCode;
  message: string;
} {
  const code = errorCodeOf(error);
  if (code === "RESET_CODE_INVALID")
    return { field: "code", code, message: messages.RESET_CODE_INVALID };
  if (code === "PASSWORD_TOO_SHORT")
    return { field: "newPassword", code, message: messages.PASSWORD_TOO_SHORT };
  if (code === "TOO_MANY_REQUESTS")
    return { field: "root", code, message: buyerAuthTexts.tooManyAttempts };
  if (code === "SERVICE_UNAVAILABLE")
    return { field: "root", code, message: buyerAuthTexts.network };
  return { field: "root", code, message: messages[code] };
}
