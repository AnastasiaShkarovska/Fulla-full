import { useEffect, useRef, useState } from "react";
import { zodResolver } from "@hookform/resolvers/zod";
import { useForm } from "react-hook-form";
import { Link, useSearchParams } from "react-router";
import {
  FieldError,
  LiveMessage,
  SubmitButton,
  describedBy,
} from "../../shared/auth/FormMessage";
import { errorMessage } from "../../shared/errors";
import { forgotPasswordTexts as t } from "../../shared/messages.uk";
import {
  forgotPasswordSchemas,
  type ForgotPasswordForm,
} from "../../shared/validation";
import {
  loginPath,
  parseResetEmail,
  parseResetFor,
  type LoginTab,
} from "./loginTabs";
import { useRequestPasswordReset } from "./passwordReset";
import styles from "../../shared/auth/AuthForm.module.css";

/**
 * /forgot-password?for=buyer|brand[&email=…]: «Забули пароль?» from /login and «Забули поточний
 * пароль?» from /account/profile (which fills in the email). A buyer gets a link by email
 * (POST /api/buyer/password-reset, ADR-0026) and always sees the same answer; for a brand it is
 * still a stub, no request goes to the server. Same card, fields and green button as /login.
 */
export function ForgotPasswordPage() {
  const [searchParams] = useSearchParams();
  const audience = parseResetFor(searchParams);
  const [sent, setSent] = useState(false);

  return (
    <ForgotPasswordCard
      audience={audience}
      initialEmail={parseResetEmail(searchParams)}
      sent={sent}
      onSent={() => setSent(true)}
    />
  );
}

/** The page body: the form before «Надіслати», the stub message after it. */
export function ForgotPasswordCard({
  audience,
  initialEmail = "",
  sent,
  onSent,
}: {
  audience: LoginTab;
  /** Filled in from /account/profile (`?email=`). */
  initialEmail?: string;
  sent: boolean;
  onSent: () => void;
}) {
  return (
    <div className={styles.page}>
      <h1 className={`${styles.title} ${styles.titleCentered}`}>{t.title}</h1>
      <div className={styles.card}>
        {/* One live region for the whole card: it exists before «Надіслати», so the answer
            is announced when it appears. */}
        <div role="status" className={styles.statusRegion}>
          {sent && (
            <p className={styles.sentMessage}>
              {audience === "buyer" ? t.buyerSent : t.sent}
            </p>
          )}
        </div>
        {sent ? (
          <PasswordResetSent audience={audience} />
        ) : (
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
 * After «Надіслати»: the way back to the login tab the user came from. It takes the focus,
 * since the button that had it is gone.
 */
function PasswordResetSent({ audience }: { audience: LoginTab }) {
  const ref = useRef<HTMLAnchorElement>(null);
  useEffect(() => ref.current?.focus(), []);
  return (
    <Link ref={ref} to={loginPath(audience)} className={styles.linkButton}>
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
  onSent: () => void;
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
      await requestReset.mutateAsync({ for: audience, login });
      onSent();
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
