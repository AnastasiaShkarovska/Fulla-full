import { zodResolver } from "@hookform/resolvers/zod";
import type { ErrorCode } from "../../api/types";
import { useForm } from "react-hook-form";
import { Link, useNavigate, useSearchParams } from "react-router";
import {
  FieldError,
  LiveMessage,
  SubmitButton,
  describedBy,
} from "../../shared/auth/FormMessage";
import { PasswordInput } from "../../shared/auth/PasswordInput";
import { useDocumentTitle } from "../../shared/documentTitle";
import { errorCodeOf } from "../../shared/errors";
import {
  buyerAuthTexts,
  messages,
  resetPasswordTexts as t,
} from "../../shared/messages.uk";
import {
  PASSWORD_MIN,
  resetPasswordSchema,
  type ResetPasswordForm,
} from "../../shared/validation";
import { forgotPasswordPath } from "./loginTabs";
import { useConfirmPasswordReset } from "./passwordReset";
import styles from "../../shared/auth/AuthForm.module.css";

/** Where the buyer goes after the reset: /login with «Пароль змінено…». */
export const PASSWORD_CHANGED_PATH = "/login?reset=done";

/**
 * /reset-password?token=…: the page of the email link (ADR-0026). The new password has the
 * registration rules; after it is saved every session of the buyer has ended and /login says
 * «Пароль змінено, увійдіть з новим паролем». Same card and green button as /login.
 */
export function ResetPasswordPage() {
  useDocumentTitle(t.pageTitle);
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();
  const confirm = useConfirmPasswordReset();
  return (
    <ResetPasswordCard
      token={searchParams.get("token")?.trim() ?? ""}
      onSubmit={async (token, newPassword) => {
        await confirm.mutateAsync({ token, newPassword });
        navigate(PASSWORD_CHANGED_PATH, { replace: true });
      }}
    />
  );
}

/** The page body; `onSubmit` sends the new password and throws the API error if it fails. */
export function ResetPasswordCard({
  token,
  onSubmit,
}: {
  token: string;
  onSubmit: (token: string, newPassword: string) => Promise<void>;
}) {
  return (
    <div className={styles.page}>
      <h1 className={`${styles.title} ${styles.titleCentered}`}>{t.title}</h1>
      <div className={styles.card}>
        {token === "" ? (
          <>
            <p className={styles.error} role="alert">
              {t.missingToken}
            </p>
            <RequestNewLink />
          </>
        ) : (
          <ResetPasswordFormView token={token} onSubmit={onSubmit} />
        )}
      </div>
    </div>
  );
}

function RequestNewLink() {
  return (
    <p className={styles.footer}>
      <Link to={forgotPasswordPath("buyer")}>{t.requestNew}</Link>
    </p>
  );
}

function ResetPasswordFormView({
  token,
  onSubmit,
}: {
  token: string;
  onSubmit: (token: string, newPassword: string) => Promise<void>;
}) {
  const {
    register,
    handleSubmit,
    setError,
    formState: { errors, isSubmitting },
  } = useForm<ResetPasswordForm>({
    resolver: zodResolver(resetPasswordSchema),
    defaultValues: { newPassword: "", confirmPassword: "" },
  });

  async function submit({ newPassword }: ResetPasswordForm) {
    try {
      await onSubmit(token, newPassword);
    } catch (error) {
      // The entered passwords stay in the fields.
      const shown = resetError(error);
      if (shown.field === "newPassword")
        setError(
          "newPassword",
          { message: shown.message },
          { shouldFocus: true },
        );
      else setError("root", { type: shown.code, message: shown.message });
    }
  }

  const newError = errors.newPassword?.message;
  const confirmError = errors.confirmPassword?.message;
  const formError = errors.root?.message;
  const linkBroken = errors.root?.type === "RESET_TOKEN_INVALID";

  return (
    <>
      <p id="reset-intro" className={styles.intro}>
        {t.intro}
      </p>
      <form className={styles.form} onSubmit={handleSubmit(submit)} noValidate>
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
            label={t.submit}
            busyLabel={t.submitting}
          />
          <LiveMessage role="alert" className={styles.error}>
            {formError ?? null}
          </LiveMessage>
        </div>
      </form>
      {linkBroken && <RequestNewLink />}
    </>
  );
}

/**
 * Where a failed confirm is shown: PASSWORD_TOO_SHORT under «Новий пароль»; a dead link, 429
 * and no connection once under the button (a dead link also offers a new one).
 */
export function resetError(error: unknown): {
  field: "newPassword" | "root";
  code: ErrorCode;
  message: string;
} {
  const code = errorCodeOf(error);
  if (code === "PASSWORD_TOO_SHORT")
    return { field: "newPassword", code, message: messages.PASSWORD_TOO_SHORT };
  if (code === "TOO_MANY_REQUESTS")
    return { field: "root", code, message: buyerAuthTexts.tooManyAttempts };
  if (code === "SERVICE_UNAVAILABLE")
    return { field: "root", code, message: buyerAuthTexts.network };
  return { field: "root", code, message: messages[code] };
}
