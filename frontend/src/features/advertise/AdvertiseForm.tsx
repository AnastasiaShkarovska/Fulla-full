import { zodResolver } from "@hookform/resolvers/zod";
import { useEffect, useRef, useState } from "react";
import { useForm } from "react-hook-form";
import { Link } from "react-router";
import { AD_FORMATS } from "../../api/types";
import {
  describedBy,
  FieldError,
  LiveMessage,
  SubmitButton,
} from "../../shared/auth/FormMessage";
import { toFormErrors } from "../../shared/errors";
import { advertiseTexts, messages } from "../../shared/messages";
import {
  advertiseRequestSchema,
  type AdvertiseRequestForm,
} from "../../shared/validation";
import { infoPath } from "../info/InfoPage";
import { sendAdvertiseRequest } from "./api";
import styles from "./AdvertiseForm.module.css";

const t = advertiseTexts.form;

const FIELDS = [
  "brandName",
  "contactName",
  "email",
  "phone",
  "formats",
  "message",
  "privacyAccepted",
] as const satisfies readonly (keyof AdvertiseRequestForm)[];

const TEXT_INPUTS = [
  { name: "brandName", type: "text", autoComplete: "organization" },
  { name: "contactName", type: "text", autoComplete: "name" },
  { name: "email", type: "email", autoComplete: "email" },
  { name: "phone", type: "tel", autoComplete: "tel" },
] as const;

/** «Залишити заявку»: after a successful send the thanks take the form's place. */
export function AdvertiseForm() {
  const [sent, setSent] = useState(false);
  const {
    register,
    handleSubmit,
    setError,
    formState: { errors, isSubmitting },
  } = useForm<AdvertiseRequestForm>({
    resolver: zodResolver(advertiseRequestSchema),
    defaultValues: {
      brandName: "",
      contactName: "",
      email: "",
      phone: "",
      formats: [],
      message: "",
      privacyAccepted: false,
    },
  });

  async function onSubmit(values: AdvertiseRequestForm) {
    try {
      await sendAdvertiseRequest(values);
      setSent(true);
    } catch (error) {
      // Everything typed stays in the form; the focus goes to the first wrong field.
      const { fields, form } = toFormErrors(
        error,
        Object.fromEntries(FIELDS.map((field) => [field, field])) as Record<
          string,
          (typeof FIELDS)[number]
        >,
      );
      const first = FIELDS.find((field) => fields[field] !== undefined);
      for (const field of FIELDS) {
        const code = fields[field];
        if (code !== undefined) {
          setError(
            field,
            { message: messages[code] },
            { shouldFocus: field === first },
          );
        }
      }
      if (form !== null) setError("root", { message: messages[form] });
    }
  }

  if (sent) return <AdvertiseThanks />;

  return (
    <form className={styles.form} onSubmit={handleSubmit(onSubmit)} noValidate>
      {TEXT_INPUTS.map(({ name, type, autoComplete }) => (
        <div key={name}>
          <label htmlFor={`ad-${name}`}>{t[name]}</label>
          <input
            id={`ad-${name}`}
            type={type}
            autoComplete={autoComplete}
            aria-invalid={errors[name] ? true : undefined}
            aria-describedby={describedBy(errors[name] && `ad-${name}-error`)}
            {...register(name)}
          />
          <FieldError id={`ad-${name}-error`} message={errors[name]?.message} />
        </div>
      ))}

      <fieldset
        className={styles.formats}
        aria-describedby={describedBy(errors.formats && "ad-formats-error")}
      >
        <legend>{t.formats}</legend>
        {AD_FORMATS.map((format) => (
          <label key={format} className={styles.choice}>
            <input type="checkbox" value={format} {...register("formats")} />
            <span>{advertiseTexts.formats[format].title}</span>
          </label>
        ))}
        <FieldError id="ad-formats-error" message={errors.formats?.message} />
      </fieldset>

      <div className={styles.full}>
        <label htmlFor="ad-message">{t.message}</label>
        <textarea
          id="ad-message"
          rows={5}
          aria-invalid={errors.message ? true : undefined}
          aria-describedby={describedBy(errors.message && "ad-message-error")}
          {...register("message")}
        />
        <FieldError id="ad-message-error" message={errors.message?.message} />
      </div>

      <div className={styles.full}>
        <div className={styles.choice}>
          <input
            id="ad-privacy"
            type="checkbox"
            aria-invalid={errors.privacyAccepted ? true : undefined}
            aria-describedby={describedBy(
              errors.privacyAccepted && "ad-privacy-error",
            )}
            {...register("privacyAccepted")}
          />
          <label htmlFor="ad-privacy">
            {t.privacyStart} {/* In a new tab: the filled form stays open. */}
            <Link
              to={infoPath("privacy")}
              target="_blank"
              rel="noopener noreferrer"
            >
              {t.privacyLink}
            </Link>
          </label>
        </div>
        <FieldError
          id="ad-privacy-error"
          message={errors.privacyAccepted?.message}
        />
      </div>

      <div className={`${styles.full} ${styles.submit}`}>
        <SubmitButton
          busy={isSubmitting}
          label={t.submit}
          busyLabel={t.submitting}
        />
        <LiveMessage role="alert">{errors.root?.message ?? null}</LiveMessage>
      </div>
    </form>
  );
}

/** Takes the focus, so it is read out and stays in view where the form was. */
export function AdvertiseThanks() {
  const ref = useRef<HTMLParagraphElement>(null);
  useEffect(() => ref.current?.focus(), []);
  return (
    <p ref={ref} className={styles.thanks} role="status" tabIndex={-1}>
      {t.thanks}
    </p>
  );
}
