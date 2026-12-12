import { zodResolver } from "@hookform/resolvers/zod";
import { useForm } from "react-hook-form";
import { Link, useNavigate, useSearchParams } from "react-router";
import {
  FieldError,
  LiveMessage,
  SubmitButton,
  describedBy,
} from "../../shared/auth/FormMessage";
import { PasswordInput } from "../../shared/auth/PasswordInput";
import { buyerAuthTexts as t, loginTexts } from "../../shared/messages";
import {
  buyerLoginSchema,
  type BuyerLoginForm as BuyerLoginValues,
} from "../../shared/validation";
import {
  PATH_AFTER_LOGIN,
  useBuyerLogin,
  type AccountLocationState,
} from "./api";
import { parseNextPath } from "../../shared/loginNext";
import { forgotPasswordPath, registerPath, showLoginError } from "./loginTabs";
import styles from "../../shared/auth/AuthForm.module.css";

/**
 * Buyer login form (US-03), the «Вхід» tab of /login: name, «Email або номер телефону»,
 * password. Field errors come from zod; the server's (ADR-0018) go under their field. After
 * login the guest «Вподобане» is merged and the profile page /account opens.
 */
export function BuyerLoginForm() {
  const login = useBuyerLogin();
  const navigate = useNavigate();
  // /login?next=…: back to the page the login was asked from («Залишити відгук»).
  const [search] = useSearchParams();
  const nextPath = parseNextPath(search);
  const {
    register,
    handleSubmit,
    setError,
    formState: { errors, isSubmitting },
  } = useForm<BuyerLoginValues>({
    resolver: zodResolver(buyerLoginSchema),
    defaultValues: { name: "", login: "", password: "" },
  });

  async function onSubmit(credentials: BuyerLoginValues) {
    try {
      const { skipped } = await login.mutateAsync(credentials);
      const state: AccountLocationState = { skippedFavorites: skipped };
      await navigate(nextPath ?? PATH_AFTER_LOGIN, { state });
    } catch (error) {
      // The entered data stays in the form (US-03 S2); the error goes under its field with
      // the focus there (ADR-0018).
      showLoginError<keyof BuyerLoginValues>(error, "buyer", setError);
    }
  }

  const nameError = errors.name?.message;
  const loginError = errors.login?.message;
  const passwordError = errors.password?.message;

  return (
    <form className={styles.form} onSubmit={handleSubmit(onSubmit)} noValidate>
      <div className={styles.field}>
        <label htmlFor="buyer-name">{loginTexts.buyerName}</label>
        <input
          id="buyer-name"
          type="text"
          autoComplete="given-name"
          aria-invalid={nameError ? true : undefined}
          aria-describedby={describedBy(nameError && "buyer-name-error")}
          {...register("name")}
        />
        <FieldError id="buyer-name-error" message={nameError} />
      </div>
      <div className={styles.field}>
        <label htmlFor="buyer-login">{t.loginLabel}</label>
        <input
          id="buyer-login"
          type="text"
          inputMode="email"
          autoComplete="username"
          aria-invalid={loginError ? true : undefined}
          aria-describedby={describedBy(loginError && "buyer-login-error")}
          {...register("login")}
        />
        <FieldError
          id="buyer-login-error"
          message={loginError}
          action={
            errors.login?.type === "EMAIL_NOT_FOUND" && (
              <Link to={registerPath("buyer")}>{loginTexts.registerLink}</Link>
            )
          }
        />
      </div>
      <div className={styles.field}>
        <label htmlFor="buyer-password">{t.password}</label>
        <PasswordInput
          id="buyer-password"
          autoComplete="current-password"
          aria-invalid={passwordError ? true : undefined}
          aria-describedby={describedBy(
            passwordError && "buyer-password-error",
          )}
          {...register("password")}
        />
        <FieldError id="buyer-password-error" message={passwordError} />
        <p className={styles.forgot}>
          <Link to={forgotPasswordPath("buyer")} className={styles.forgotLink}>
            {loginTexts.forgotPassword}
          </Link>
        </p>
      </div>
      <div className={styles.actions}>
        <SubmitButton
          busy={isSubmitting}
          label={t.login}
          busyLabel={t.loggingIn}
        />
        <LiveMessage role="alert" className={styles.error}>
          {errors.root?.message ?? null}
        </LiveMessage>
      </div>
    </form>
  );
}
