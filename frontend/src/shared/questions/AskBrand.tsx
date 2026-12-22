import {
  useContext,
  useEffect,
  useId,
  useState,
  type ReactNode,
  type Ref,
  type SyntheticEvent,
} from "react";
import { createPortal } from "react-dom";
import {
  QueryClientContext,
  useMutation,
  useQuery,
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
import { errorMessage } from "../errors";
import { CloseIcon, MessageIcon } from "../icons";
import { loginPathWithNext } from "../loginNext";
import { questionTexts as t } from "../messages";
import { handleCancelEvent, isBackdropClick } from "../modalControl";
import { formatPrice } from "../price";
import { useModal } from "../reviews/useModal";
import { ChatThreadView, useReportState } from "./ChatThread";
import { openThreadFor, questionServerErrors } from "./questionLogic";
import {
  askQuestion,
  getMyQuestion,
  getMyQuestions,
  myQuestionKey,
  myQuestionsKey,
  myQuestionsUnreadKey,
  reportAsBuyer,
  writeMyQuestion,
} from "./questionsApi";
import styles from "./Questions.module.css";

type Stoppable = Pick<SyntheticEvent, "stopPropagation">;
/** Nothing inside may flip, swipe or open the card. */
const stop = (event: Stoppable) => event.stopPropagation();

/** The product as the dialog's mini card shows it. */
export type MiniProduct = Pick<
  FeedCard,
  "id" | "name" | "brandName" | "priceUah"
> & { photoUrl?: string | null };

/** ?ask=<productId>: after logging in the buyer comes back with the chat open. */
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
 * «Написати бренду» on the open card's back: a grey pill with a speech bubble. A guest gets
 * «Увійдіть, щоб запитати» (and comes back to the dialog after logging in), a buyer the chat with
 * the brand about this product. Questions are private: only the brand sees them, the
 * answer comes to the chat and «Мої питання». Needs TanStack Query and the router (the card is also drawn in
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
          <ChatDialog product={card} onClose={() => setDialog(null)} />,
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
      onCancel={(event) => {
        // React passes it through the portal: Esc would close the product's window too.
        stop(event);
        handleCancelEvent(event, onClose);
      }}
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

/* ---------- The chat about this product ---------- */

/**
 * The chat dialog's frame without hooks: the title with «×», the product's compact mini card and
 * the chat below it (it fills the rest; only the messages scroll). On a phone it is a bottom sheet
 * over the whole width (Questions.module.css).
 */
export function ChatDialogView({
  titleId,
  product,
  onClose,
  dialogRef,
  closeRef,
  children,
}: {
  titleId: string;
  product: MiniProduct;
  onClose: () => void;
  dialogRef?: Ref<HTMLDialogElement>;
  closeRef?: Ref<HTMLButtonElement>;
  children: ReactNode;
}) {
  return (
    <dialog
      ref={dialogRef}
      className={`${styles.dialog} ${styles.chatDialog}`}
      aria-labelledby={titleId}
      data-no-flip=""
      data-no-swipe=""
      onCancel={(event) => {
        // React passes it through the portal: Esc would close the product's window too.
        stop(event);
        handleCancelEvent(event, onClose);
      }}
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
            {t.chatTitle}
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
        {children}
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

/** While the dialog is open the brand's answer appears by itself. */
const CHAT_REFRESH_MS = 15_000;

/**
 * The buyer's chat with the brand about this product: the newest thread that is not closed, or an
 * empty chat whose first message starts one. Mounted only while open.
 */
function ChatDialog({
  product,
  onClose,
}: {
  product: MiniProduct;
  onClose: () => void;
}) {
  const queryClient = useQueryClient();
  const titleId = useId();
  const { dialogRef, focusRef } = useModal<HTMLButtonElement>();
  const [draft, setDraft] = useState("");
  const [error, setError] = useState<string | null>(null);

  // Asked anew on every opening: an old list could hide a thread and start a second one.
  const list = useQuery({
    queryKey: myQuestionsKey,
    queryFn: getMyQuestions,
    refetchOnMount: "always",
    refetchOnWindowFocus: false,
  });
  const listReady = list.isFetchedAfterMount && list.isSuccess;
  const foundId = openThreadFor(list.data ?? [], product.id)?.id ?? null;
  // The dialog keeps its thread, also when the brand closes it meanwhile (state adjusted while
  // rendering); the next opening starts a new one.
  const [keptId, setKeptId] = useState<string | null>(null);
  if (keptId === null && listReady && foundId !== null) setKeptId(foundId);
  const threadId = keptId ?? foundId;

  const thread = useQuery({
    queryKey: myQuestionKey(threadId ?? ""),
    queryFn: () => getMyQuestion(threadId ?? ""),
    enabled: threadId !== null,
    refetchOnMount: "always",
    refetchInterval: CHAT_REFRESH_MS,
  });

  // Loading the thread marks the brand's answers read on the server: the badges follow.
  const messagesCount = thread.data?.messages.length;
  useEffect(() => {
    if (messagesCount === undefined) return;
    void queryClient.invalidateQueries({ queryKey: myQuestionsUnreadKey });
    void queryClient.invalidateQueries({
      queryKey: myQuestionsKey,
      exact: true,
    });
  }, [messagesCount, queryClient]);

  const send = useMutation({
    mutationFn: (text: string) =>
      threadId === null
        ? askQuestion({ productId: product.id, text })
        : writeMyQuestion(threadId, text),
    onSuccess: async (updated) => {
      const queryKey = myQuestionKey(updated.id);
      // A refresh that started before the message must not overwrite it.
      await queryClient.cancelQueries({ queryKey });
      queryClient.setQueryData(queryKey, updated);
      setKeptId(updated.id);
      setDraft("");
      setError(null);
    },
    onError: (failure) => {
      const shown = questionServerErrors(failure);
      setError(shown.form ?? shown.fields.text ?? null);
      // The brand may have closed the thread: show it as it is now.
      if (threadId !== null) {
        void queryClient.invalidateQueries({
          queryKey: myQuestionKey(threadId),
        });
      }
    },
  });
  const reports = useReportState(reportAsBuyer);

  const failure = threadId === null ? list.error : thread.error;
  const ready = threadId === null ? listReady : thread.data !== undefined;
  return (
    <ChatDialogView
      titleId={titleId}
      product={product}
      onClose={onClose}
      dialogRef={dialogRef}
      closeRef={focusRef}
    >
      {ready ? (
        <ChatThreadView
          thread={threadId === null ? null : (thread.data ?? null)}
          emptyText={t.chatEmpty}
          reader="BUYER"
          draft={draft}
          sending={send.isPending}
          error={error}
          reported={reports.reported}
          confirmReport={reports.confirm}
          placeholder={t.write}
          closedNote={t.chatClosedNote}
          onDraft={setDraft}
          onSend={() => send.mutate(draft.trim())}
          onReport={reports.onReport}
        />
      ) : failure !== null ? (
        <p className={styles.error} role="alert">
          {errorMessage(failure)}
        </p>
      ) : (
        <p className={styles.text} role="status">
          {t.loading}
        </p>
      )}
    </ChatDialogView>
  );
}
