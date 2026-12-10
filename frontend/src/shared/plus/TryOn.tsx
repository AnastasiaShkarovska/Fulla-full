import { QueryClientContext } from "@tanstack/react-query";
import {
  useCallback,
  useContext,
  useEffect,
  useId,
  useRef,
  useState,
  type ReactNode,
  type Ref,
  type SyntheticEvent,
} from "react";
import { createPortal } from "react-dom";
import { useInRouterContext, useLocation, useNavigate } from "react-router";
import type { FeedCard } from "../../api/types";
import {
  withProduct,
  type ProductModalState,
} from "../../features/catalog/productParam";
import { CloseIcon } from "../icons";
import { plusTexts as t } from "../messages.uk";
import {
  handleCancelEvent,
  isBackdropClick,
  lockPageScroll,
  openModal,
} from "../modalControl";
import { useNoDragStart } from "../ProductCard/parts";
import {
  requestTryOn,
  tryOnAction,
  tryOnPhotoUrl,
  usePlus,
  type TryOnAction,
} from "./plusApi";
import {
  tryOnCaption,
  tryOnErrorState,
  tryOnMode,
  type TryOnState,
} from "./tryOnState";
import hedgehogIcon from "../../assets/brand/fulla-hedgehog-icon.png";
import styles from "./TryOn.module.css";
import { TryOnTips } from "./TryOnTips";
import { CompleteTheLook } from "./CompleteTheLook";

/** The pages whose ?product= opens any card of the feed: the catalogue and its categories. */
const PRODUCT_PAGES = new Set(["/", "/categories"]);

/**
 * Where a suggestion of «Доповни образ» opens: the catalogue opens it over itself (its filters
 * stay); any other page (the swipe feed, search, «Вподобане»…) goes to the catalogue with it.
 */
export function lookProductTarget(
  pathname: string,
  search: string,
  productId: string,
): { pathname: string; search: string } {
  const inPlace = PRODUCT_PAGES.has(pathname);
  const params = withProduct(
    new URLSearchParams(inPlace ? search : ""),
    productId,
  );
  return {
    pathname: inPlace ? pathname : "/",
    search: `?${params.toString()}`,
  };
}

/**
 * «Приміряти» on the open card (ADR-0030), part of the ONE card, so the swipe feed and the
 * product modal show the same: with FULLA+ and a photo it opens «Примірка»; a guest or a buyer
 * without FULLA+ goes to /plus; with FULLA+ but no photo there is no button. Outside the app's
 * QueryClientProvider or router (static renders in tests) it renders nothing.
 */
export function TryOnButton({ card }: { card: FeedCard }) {
  const hasQueries = useContext(QueryClientContext) !== undefined;
  const inRouter = useInRouterContext();
  if (!hasQueries || !inRouter) return null;
  return <TryOnButtonInner card={card} />;
}

function TryOnButtonInner({ card }: { card: FeedCard }) {
  const plus = usePlus();
  const navigate = useNavigate();
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLButtonElement>(null);
  const action = tryOnAction(plus);
  useNoDragStart(ref, action);
  const uploadedAt = plus.status?.tryOnPhotoUploadedAt ?? null;
  return (
    <>
      <TryOnButtonView
        action={action}
        name={card.name}
        buttonRef={ref}
        onPress={() => {
          if (action === "plus") void navigate("/plus");
          else setOpen(true);
        }}
      />
      {open && uploadedAt !== null && (
        <TryOnDialog
          card={card}
          photoUrl={tryOnPhotoUrl(uploadedAt)}
          onClose={() => setOpen(false)}
        />
      )}
    </>
  );
}

type StoppableEvent = Pick<SyntheticEvent, "stopPropagation">;
const stop = (event: StoppableEvent) => event.stopPropagation();

/**
 * Hook-free markup of «Приміряти» (the tests call it in node). Like «ПЕРЕВЕРНУТИ»: pressing it
 * never starts a swipe and its click never flips the card.
 */
export function TryOnButtonView({
  action,
  name,
  onPress,
  buttonRef,
}: {
  action: TryOnAction;
  name: string;
  onPress: () => void;
  buttonRef?: Ref<HTMLButtonElement>;
}) {
  if (action === "hidden") return null;
  return (
    <button
      ref={buttonRef}
      type="button"
      className={styles.tryOn}
      data-try-on={action}
      data-no-swipe=""
      draggable={false}
      aria-label={t.tryOnLabel(name)}
      onPointerDown={stop}
      onClick={(event) => {
        stop(event);
        onPress();
      }}
    >
      {t.tryOn}
      {action === "plus" && (
        <span className={styles.plusBadge} aria-hidden="true">
          {t.name}
        </span>
      )}
    </button>
  );
}

/**
 * «Примірка»: the buyer's photo and the product's, then the picture from POST /api/try-on
 * (asked as soon as the window opens; «Спробувати ще раз» after an error). Rendered into
 * <body>, so its clicks, keys and drags never reach the card or the swipe under it.
 */
function TryOnDialog({
  card: openedWith,
  photoUrl,
  onClose,
}: {
  card: FeedCard;
  photoUrl: string;
  onClose: () => void;
}) {
  const titleId = useId();
  // «Приміряти» under «Доповни образ» tries another thing on with the same photo.
  const [card, setCard] = useState(openedWith);
  const navigate = useNavigate();
  const location = useLocation();
  const dialogRef = useRef<HTMLDialogElement>(null);
  const closeRef = useRef<HTMLButtonElement>(null);
  // Loading from the start: the picture is asked as soon as the window opens.
  const [state, setState] = useState<TryOnState>({ kind: "loading" });
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (dialog === null) return;
    const opener =
      document.activeElement instanceof HTMLElement
        ? document.activeElement
        : null;
    const close = openModal(dialog, opener, closeRef.current);
    const unlock = lockPageScroll(document.body);
    return () => {
      unlock();
      close();
    };
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    let url: string | null = null;
    requestTryOn(card.id, controller.signal).then(
      ({ blob, mode }) => {
        url = URL.createObjectURL(blob);
        setState({ kind: "done", url, mode: tryOnMode(mode) });
      },
      (error: unknown) => {
        if (controller.signal.aborted) return;
        setState(tryOnErrorState(error));
      },
    );
    return () => {
      controller.abort();
      if (url !== null) URL.revokeObjectURL(url);
    };
  }, [card.id, attempt]);

  const retry = useCallback(() => {
    setState({ kind: "loading" });
    setAttempt((n) => n + 1);
  }, []);

  const tryOnOther = (next: FeedCard) => {
    if (next.id === card.id) return;
    setState({ kind: "loading" });
    setCard(next);
    dialogRef.current?.scrollTo({ top: 0 });
  };

  // A suggestion's open card: the catalogue opens it over itself (its filters stay); any
  // other page goes to the catalogue with it open. «×» there goes back here.
  const openProduct = (product: FeedCard) => {
    onClose();
    const state: ProductModalState = { productModal: true };
    void navigate(
      lookProductTarget(location.pathname, location.search, product.id),
      { state },
    );
  };

  return createPortal(
    <TryOnDialogView
      titleId={titleId}
      productName={card.name}
      productPhotoUrl={card.photoUrl}
      photoUrl={photoUrl}
      state={state}
      onClose={onClose}
      onRetry={retry}
      dialogRef={dialogRef}
      closeRef={closeRef}
      look={
        <CompleteTheLook
          product={card}
          onTryOn={tryOnOther}
          onOpen={openProduct}
        />
      }
    />,
    document.body,
  );
}

/** Hook-free markup of «Примірка» (the tests call it in node). */
export function TryOnDialogView({
  titleId,
  productName,
  productPhotoUrl,
  state,
  onClose,
  onRetry,
  dialogRef,
  closeRef,
  look,
}: {
  titleId: string;
  productName: string;
  productPhotoUrl: string;
  photoUrl: string;
  state: TryOnState;
  onClose: () => void;
  onRetry: () => void;
  dialogRef?: Ref<HTMLDialogElement>;
  closeRef?: Ref<HTMLButtonElement>;
  /** «Доповни образ» under the picture (CompleteTheLook); visible while it loads. */
  look?: ReactNode;
}) {
  const caption = tryOnCaption(state);
  return (
    <dialog
      ref={dialogRef}
      className={styles.dialog}
      aria-labelledby={titleId}
      data-no-swipe=""
      onCancel={(event) => {
        // Esc closes this window only, never the product modal under it.
        event.stopPropagation();
        handleCancelEvent(event, onClose);
      }}
      onClick={(event) => {
        event.stopPropagation();
        if (isBackdropClick(event)) onClose();
      }}
      onPointerDown={stop}
      onKeyDown={stop}
    >
      <div className={styles.content}>
        <div className={styles.head}>
          <h2 id={titleId} className={styles.title}>
            <img
              src={hedgehogIcon}
              alt=""
              aria-hidden="true"
              className={styles.titleIcon}
              draggable={false}
            />
            {t.tryOnTitle}
          </h2>
          <button
            ref={closeRef}
            type="button"
            className={styles.close}
            aria-label={t.close}
            onClick={onClose}
          >
            <CloseIcon />
          </button>
        </div>
        <div className={styles.sources}>
          <figure className={styles.source}>
            <img
              src={productPhotoUrl}
              alt={productName}
              className={styles.sourceImg}
            />
            <figcaption>{t.tryOnProduct}</figcaption>
          </figure>
          <TryOnTips />
        </div>
        <div className={styles.result} aria-live="polite">
          {state.kind === "loading" && (
            <p className={styles.loading} role="status">
              <span className={styles.spinner} aria-hidden="true" />
              {t.tryOnLoading}
            </p>
          )}
          {state.kind === "done" && (
            <figure className={styles.resultFigure}>
              <img
                src={state.url}
                alt={t.tryOnResultAlt(productName)}
                className={styles.resultImg}
              />
              {caption !== null && (
                <figcaption
                  className={
                    state.mode === "fallback" ? styles.busyNote : undefined
                  }
                  role={state.mode === "fallback" ? "alert" : undefined}
                >
                  {caption}
                </figcaption>
              )}
              {state.mode === "fallback" && (
                <button
                  type="button"
                  className={styles.retry}
                  onClick={onRetry}
                >
                  {t.tryOnAgain}
                </button>
              )}
            </figure>
          )}
          {state.kind === "error" && (
            <div className={styles.errorBox}>
              <p className={styles.error} role="alert">
                {state.message}
              </p>
              {state.canRetry && (
                <button
                  type="button"
                  className={styles.retry}
                  onClick={onRetry}
                >
                  {t.tryOnAgain}
                </button>
              )}
            </div>
          )}
        </div>
        {look}
      </div>
    </dialog>
  );
}
