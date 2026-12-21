import {
  useContext,
  useEffect,
  useId,
  useState,
  type Ref,
  type SyntheticEvent,
} from "react";
import { createPortal } from "react-dom";
import {
  QueryClientContext,
  useMutation,
  useQueryClient,
} from "@tanstack/react-query";
import {
  Link,
  useInRouterContext,
  useLocation,
  useSearchParams,
} from "react-router";
import type { FeedCard } from "../../api/types";
import { useBuyerSession } from "../buyerSession";
import { CloseIcon, MessageIcon } from "../icons";
import { loginPathWithNext } from "../loginNext";
import { questionTexts as t } from "../messages";
import { handleCancelEvent, isBackdropClick } from "../modalControl";
import { formatPrice } from "../price";
import { useModal } from "../reviews/useModal";
import {
  EMPTY_QUESTION,
  questionServerErrors,
  validateQuestion,
  type QuestionFormErrors,
  type QuestionFormValues,
} from "./questionLogic";
import { QUESTION_TEXT_MAX, askQuestion, myQuestionsKey } from "./questionsApi";
import styles from "./Questions.module.css";

type Stoppable = Pick<SyntheticEvent, "stopPropagation">;
/** Nothing inside may flip, swipe or open the card. */
const stop = (event: Stoppable) => event.stopPropagation();

/** The product as the dialog's mini card shows it. */
export type MiniProduct = Pick<
  FeedCard,
  "id" | "name" | "brandName" | "priceUah"
> & { photoUrl?: string | null };

/** ?ask=<productId>: after logging in the buyer comes back with the question dialog open. */
export const ASK_PARAM = "ask";

/**
 * Where a guest returns after logging in: this page with ?ask=<id>, so the dialog opens again.
 * Without ?product= (the feed, a page without the product window) the catalogue opens the
 * product's window (/?product=<id>&ask=<id>), so the card is surely there.
 */
export function askReturnPath(
  pathname: string,
  search: string,
  productId: string,
): string {
  const params = new URLSearchParams(search);
  if (!params.has("product")) {
    return `/?${new URLSearchParams({ product: productId, [ASK_PARAM]: productId }).toString()}`;
  }
  params.set(ASK_PARAM, productId);
  return `${pathname}?${params.toString()}`;
}

/**
 * «Запитати бренд про цю річ» beside the sizes on the open card's back: a secondary link with a
 * speech bubble. A guest gets «Увійдіть, щоб запитати» (and comes back to the dialog after
 * logging in), a buyer the question dialog. Questions are private: only the brand sees them, the
 * answer comes to «Мої питання». Needs TanStack Query and the router (the card is also drawn in
 * tests without them: then nothing).
 */
export function AskBrandButton({ card }: { card: MiniProduct }) {
  const hasQueries = useContext(QueryClientContext) !== undefined;
  const inRouter = useInRouterContext();
  if (!hasQueries || !inRouter) return null;
  return <AskBrandInner card={card} />;
}

/** The button alone, without hooks (the tests read its markup). */
export function AskBrandButtonView({ onClick }: { onClick: () => void }) {
  return (
    <button
      type="button"
      className={styles.askLink}
      data-ask-brand=""
      data-no-flip=""
      data-no-swipe=""
      onPointerDown={stop}
      onKeyDown={stop}
      onClick={(event) => {
        stop(event);
        onClick();
      }}
    >
      <MessageIcon className={styles.askIcon} aria-hidden="true" />
      {t.ask}
    </button>
  );
}

function AskBrandInner({ card }: { card: MiniProduct }) {
  const session = useBuyerSession();
  const [params, setParams] = useSearchParams();
  const [dialog, setDialog] = useState<"login" | "ask" | null>(null);
  // Back from the login with ?ask=<this card>: open the dialog once (state adjusted while
  // rendering), then an effect drops the parameter (the router may not navigate while rendering).
  const returning = params.get(ASK_PARAM) === card.id && session.isLoggedIn;
  const [reopened, setReopened] = useState(false);
  if (returning && !reopened) {
    setReopened(true);
    setDialog("ask");
  }
  useEffect(() => {
    if (!returning) return;
    setParams(
      (current) => {
        const next = new URLSearchParams(current);
        next.delete(ASK_PARAM);
        return next;
      },
      { replace: true },
    );
  }, [returning, setParams]);
  return (
    <>
      <AskBrandButtonView
        onClick={() => {
          if (session.isPending) return;
          setDialog(session.isLoggedIn ? "ask" : "login");
        }}
      />
      {dialog === "login" &&
        createPortal(
          <LoginToAskDialog
            productId={card.id}
            onClose={() => setDialog(null)}
          />,
          document.body,
        )}
      {dialog === "ask" &&
        createPortal(
          <QuestionDialog product={card} onClose={() => setDialog(null)} />,
          document.body,
        )}
    </>
  );
}

/* ---------- «Увійдіть, щоб запитати» ---------- */

export function LoginToAskView({
  titleId,
  loginTo,
  registerTo,
  onClose,
  dialogRef,
  closeRef,
}: {
  titleId: string;
  loginTo: string;
  registerTo: string;
  onClose: () => void;
  dialogRef?: Ref<HTMLDialogElement>;
  closeRef?: Ref<HTMLButtonElement>;
}) {
  return (
    <dialog
      ref={dialogRef}
      className={styles.dialog}
      aria-labelledby={titleId}
      data-no-flip=""
      data-no-swipe=""
      onCancel={(event) => handleCancelEvent(event, onClose)}
      onClick={(event) => {
        stop(event);
        if (isBackdropClick(event)) onClose();
      }}
      onPointerDown={stop}
      onKeyDown={stop}
    >
      <div className={styles.dialogContent}>
        <div className={styles.dialogHead}>
          <h2 id={titleId} className={styles.dialogTitle}>
            {t.loginTitle}
          </h2>
          <button
            ref={closeRef}
            type="button"
            className={styles.close}
            aria-label={t.close}
            onClick={onClose}
          >
            <CloseIcon aria-hidden="true" />
          </button>
        </div>
        <p className={styles.text}>{t.loginText}</p>
        <div className={styles.actions}>
          <Link to={registerTo} className={styles.secondary}>
            {t.registerCta}
          </Link>
          <Link to={loginTo} className={styles.primary}>
            {t.loginCta}
          </Link>
        </div>
      </div>
    </dialog>
  );
}

function LoginToAskDialog({
  productId,
  onClose,
}: {
  productId: string;
  onClose: () => void;
}) {
  const titleId = useId();
  const location = useLocation();
  const { dialogRef, focusRef } = useModal<HTMLButtonElement>();
  const here = askReturnPath(location.pathname, location.search, productId);
  return (
    <LoginToAskView
      titleId={titleId}
      loginTo={loginPathWithNext(here)}
      registerTo={`/register?${new URLSearchParams({ next: here }).toString()}`}
      onClose={onClose}
      dialogRef={dialogRef}
      closeRef={focusRef}
    />
  );
}

/* ---------- The question ---------- */

export interface QuestionFormViewProps {
  titleId: string;
  product: MiniProduct;
  values: QuestionFormValues;
  errors: QuestionFormErrors;
  formError: string | null;
  busy: boolean;
  /** After «Надіслати»: the thanks with «Мої питання». */
  sent: boolean;
  onChange: (values: QuestionFormValues) => void;
  onSubmit: () => void;
  onClose: () => void;
  dialogRef?: Ref<HTMLDialogElement>;
  closeRef?: Ref<HTMLButtonElement>;
}

/**
 * The question dialog without hooks: the product's mini card, the text with «N/1000», «Бренд
 * відповість вам особисто — …» and the cherry «Надіслати»; then «Питання надіслано бренду». On
 * a phone it is a bottom sheet over the whole width (Questions.module.css).
 */
export function QuestionFormView({
  titleId,
  product,
  values,
  errors,
  formError,
  busy,
  sent,
  onChange,
  onSubmit,
  onClose,
  dialogRef,
  closeRef,
}: QuestionFormViewProps) {
  const textId = `${titleId}-text`;
  const textErrorId = `${titleId}-text-error`;
  const hintId = `${titleId}-hint`;
  return (
    <dialog
      ref={dialogRef}
      className={styles.dialog}
      aria-labelledby={titleId}
      data-no-flip=""
      data-no-swipe=""
      onCancel={(event) => handleCancelEvent(event, onClose)}
      onClick={(event) => {
        stop(event);
        if (isBackdropClick(event)) onClose();
      }}
      onPointerDown={stop}
      onKeyDown={stop}
    >
      <div className={styles.dialogContent}>
        <div className={styles.dialogHead}>
          <h2 id={titleId} className={styles.dialogTitle}>
            {sent ? t.sentTitle : t.modalTitle}
          </h2>
          <button
            ref={closeRef}
            type="button"
            className={styles.close}
            aria-label={t.close}
            onClick={onClose}
          >
            <CloseIcon aria-hidden="true" />
          </button>
        </div>

        <MiniCard product={product} />

        {sent ? (
          <>
            <p className={styles.text} role="status">
              {t.sentText}
            </p>
            <div className={styles.actions}>
              <button
                type="button"
                className={styles.secondary}
                onClick={onClose}
              >
                {t.close}
              </button>
              <Link to="/questions" className={styles.primary}>
                {t.openMine}
              </Link>
            </div>
          </>
        ) : (
          <form
            className={styles.form}
            noValidate
            onSubmit={(event) => {
              event.preventDefault();
              onSubmit();
            }}
          >
            <div className={styles.field}>
              <label className={styles.label} htmlFor={textId}>
                {t.textLabel}
              </label>
              <textarea
                id={textId}
                className={styles.textarea}
                value={values.text}
                maxLength={QUESTION_TEXT_MAX + 50}
                placeholder={t.placeholder}
                aria-invalid={errors.text ? true : undefined}
                aria-describedby={
                  errors.text ? `${textErrorId} ${hintId}` : hintId
                }
                onChange={(event) =>
                  onChange({ ...values, text: event.target.value })
                }
              />
              <div className={styles.textFoot}>
                <span id={hintId}>{t.hint}</span>
                <span aria-live="polite">
                  {t.counter(values.text.trim().length, QUESTION_TEXT_MAX)}
                </span>
              </div>
              {errors.text && (
                <p id={textErrorId} className={styles.error} role="alert">
                  {errors.text}
                </p>
              )}
            </div>

            {formError !== null && (
              <p className={styles.error} role="alert">
                {formError}
              </p>
            )}

            <div className={styles.actions}>
              <button type="submit" className={styles.send} disabled={busy}>
                {busy ? t.sending : t.send}
              </button>
            </div>
          </form>
        )}
      </div>
    </dialog>
  );
}

/** The product's photo, name, brand and price at the top of the dialog. */
export function MiniCard({ product }: { product: MiniProduct }) {
  return (
    <div className={styles.mini}>
      {product.photoUrl ? (
        <img
          className={styles.miniPhoto}
          src={product.photoUrl}
          alt=""
          loading="lazy"
        />
      ) : (
        <span className={styles.miniPhoto} aria-hidden="true" />
      )}
      <div className={styles.miniText}>
        <p className={styles.miniName}>{product.name}</p>
        <p className={styles.miniMeta}>
          {product.brandName} · {formatPrice(product.priceUah)}
        </p>
      </div>
    </div>
  );
}

/** Sends the question (POST /api/questions) and shows the thanks. Mounted only while open. */
export function QuestionDialog({
  product,
  onClose,
}: {
  product: MiniProduct;
  onClose: () => void;
}) {
  const queryClient = useQueryClient();
  const titleId = useId();
  const { dialogRef, focusRef } = useModal<HTMLButtonElement>();
  const [values, setValues] = useState<QuestionFormValues>(EMPTY_QUESTION);
  const [errors, setErrors] = useState<QuestionFormErrors>({});
  const [formError, setFormError] = useState<string | null>(null);
  const ask = useMutation({
    mutationFn: () =>
      askQuestion({ productId: product.id, text: values.text.trim() }),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: myQuestionsKey });
    },
    onError: (error) => {
      const shown = questionServerErrors(error);
      setErrors(shown.fields);
      setFormError(shown.form);
    },
  });
  return (
    <QuestionFormView
      titleId={titleId}
      product={product}
      values={values}
      errors={errors}
      formError={formError}
      busy={ask.isPending}
      sent={ask.isSuccess}
      dialogRef={dialogRef}
      closeRef={focusRef}
      onChange={(next) => {
        setValues(next);
        setErrors({});
      }}
      onSubmit={() => {
        const found = validateQuestion(values);
        setErrors(found);
        setFormError(null);
        if (Object.keys(found).length === 0) ask.mutate();
      }}
      onClose={onClose}
    />
  );
}
