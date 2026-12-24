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
import { useInRouterContext, useNavigate } from "react-router";
import type { FeedCard } from "../../api/types";
import { showFavoritesLimit, useFavoritesLimit } from "../favoritesLimit";
import { CloseIcon, HeartIcon } from "../icons";
import { plusTexts as t } from "../messages";
import {
  handleCancelEvent,
  isBackdropClick,
  lockPageScroll,
  openModal,
} from "../modalControl";
import { useNoDragStart } from "../ProductCard/parts";
import { favoriteList, toggleFavorite, useProductList } from "../productLists";
import { ProductModal } from "../SavedProducts/ProductModal";
import {
  OUTFIT_SEPARATOR,
  requestTryOn,
  tryOnAction,
  tryOnPhotoUrl,
  usePlus,
  type TryOnAction,
} from "./plusApi";
import {
  createTryOnResults,
  showThing,
  type TryOnResults,
} from "./tryOnResults";
import { tryOnCaption, tryOnErrorState, type TryOnState } from "./tryOnState";
import hedgehogIcon from "../../assets/brand/fulla-hedgehog-icon.png";
import styles from "./TryOn.module.css";
import { TryOnPickContext } from "./tryOnPick";
import { TryOnTips } from "./TryOnTips";
import { CompleteTheLook } from "./CompleteTheLook";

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
  // In the open card over «Примірка»: the window already open tries the thing on.
  const pickInWindow = useContext(TryOnPickContext);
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
          else if (pickInWindow !== null) pickInWindow(card);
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

/**
 * «Приміряти образ» on a collection of the feed (FULLA+): the window opens with its first two
 * things worn together (the first one + the second as the addon); the rest of the outfit is
 * first in «Доповни образ», so a jacket is one click away. Without FULLA+ it leads to /plus.
 */
export function TryOnOutfitButton({ items }: { items: readonly FeedCard[] }) {
  const hasQueries = useContext(QueryClientContext) !== undefined;
  const inRouter = useInRouterContext();
  if (!hasQueries || !inRouter || items.length === 0) return null;
  return <TryOnOutfitButtonInner items={items} />;
}

function TryOnOutfitButtonInner({ items }: { items: readonly FeedCard[] }) {
  const plus = usePlus();
  const navigate = useNavigate();
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLButtonElement>(null);
  const action = tryOnAction(plus);
  useNoDragStart(ref, action);
  const uploadedAt = plus.status?.tryOnPhotoUploadedAt ?? null;
  const [first, second, third] = items;
  return (
    <>
      <TryOnButtonView
        action={action}
        name={first!.name}
        text={t.tryOnOutfit}
        label={t.tryOnOutfitLabel(items.map((item) => item.name))}
        buttonRef={ref}
        onPress={() => {
          if (action === "plus") void navigate("/plus");
          else setOpen(true);
        }}
      />
      {open && uploadedAt !== null && (
        <TryOnDialog
          card={first!}
          initialAddOn={second}
          initialExtra={third}
          outfit={items}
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
  text = t.tryOn,
  label = t.tryOnLabel(name),
}: {
  action: TryOnAction;
  name: string;
  onPress: () => void;
  buttonRef?: Ref<HTMLButtonElement>;
  /** «Приміряти» by default; «Приміряти образ» on a collection. */
  text?: string;
  label?: string;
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
      aria-label={label}
      onPointerDown={stop}
      onClick={(event) => {
        stop(event);
        onPress();
      }}
    >
      {text}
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
 *
 * «Доповни образ» never leaves the window: a thing picked there is tried on TOGETHER with the
 * first one (POST /api/try-on with `baseProductId`), and both are on the left, one under the
 * other («1 · основна», «2 · доповнення» with «×»). Another pick replaces the addon; «×» goes
 * back to the first thing alone. Every picture is kept for the window's life (tryOnResults.ts,
 * key «base:addon»), so going back asks nothing again.
 * «Відкрити картку» and a photo of «Доповни образ» open the thing's card OVER the window,
 * without touching the URL; «Приміряти» in that card closes it and tries the thing on here. The
 * page under it (the swipe feed: its deck, card and counters) is never reloaded or reshuffled.
 */
function TryOnDialog({
  card: first,
  initialAddOn,
  initialExtra,
  outfit,
  photoUrl,
  onClose,
}: {
  card: FeedCard;
  initialAddOn?: FeedCard;
  initialExtra?: FeedCard;
  outfit?: readonly FeedCard[];
  photoUrl: string;
  onClose: () => void;
}) {
  const [results] = useState(() => createTryOnResults(requestTryOn));
  return (
    <TryOnSession
      first={first}
      initialAddOn={initialAddOn}
      initialExtra={initialExtra}
      outfit={outfit}
      photoUrl={photoUrl}
      onClose={onClose}
      results={results}
    />
  );
}

/** The window with its pictures given (the tests pass their own TryOnResults). */
export function TryOnSession({
  first,
  initialAddOn,
  initialExtra,
  outfit,
  photoUrl,
  onClose,
  results,
}: {
  first: FeedCard;
  /** «Приміряти образ»: the second thing of the outfit, worn with the first from the start. */
  initialAddOn?: FeedCard;
  /** «Приміряти образ»: the third thing, worn over the first two («3 · доповнення»). */
  initialExtra?: FeedCard;
  /** «Приміряти образ»: the outfit's things, first in «Доповни образ». */
  outfit?: readonly FeedCard[];
  photoUrl: string;
  onClose: () => void;
  results: TryOnResults;
}) {
  const titleId = useId();
  // The thing tried on last: the first one, or the addon picked in «Доповни образ» (worn
  // together with the first one).
  // An outfit of three: `middle` is worn between the first thing and `card` (the last one).
  const startsWithThree =
    initialAddOn !== undefined &&
    initialExtra !== undefined &&
    new Set([first.id, initialAddOn.id, initialExtra.id]).size === 3;
  const [middle, setMiddle] = useState<FeedCard | null>(
    startsWithThree ? initialAddOn : null,
  );
  const [card, setCard] = useState(
    startsWithThree
      ? initialExtra
      : initialAddOn !== undefined && initialAddOn.id !== first.id
        ? initialAddOn
        : first,
  );
  const isAddOn = card.id !== first.id;
  const baseId = wornBase(first, middle, card);
  // The open card over the window («Відкрити картку», a photo of «Доповни образ»); null = none.
  const [openCard, setOpenCard] = useState<FeedCard | null>(null);
  const dialogRef = useRef<HTMLDialogElement>(null);
  const closeRef = useRef<HTMLButtonElement>(null);
  // Loading from the start: the picture is asked as soon as the window opens.
  const [state, setState] = useState<TryOnState>(() =>
    shown(results, card, baseId),
  );
  const [attempt, setAttempt] = useState(0);
  const favorites = useProductList(favoriteList);
  const { limit } = useFavoritesLimit();

  useEffect(() => {
    const dialog = dialogRef.current;
    if (dialog === null) return;
    const opener =
      document.activeElement instanceof HTMLElement
        ? document.activeElement
        : null;
    const close = openModal(dialog, opener, closeRef.current);
    // The title is always seen first, whatever the browser scrolled to.
    dialog.scrollTop = 0;
    const unlock = lockPageScroll(document.body);
    return () => {
      unlock();
      close();
    };
  }, []);

  // Closing the window cancels what still runs and frees the pictures.
  useEffect(() => () => results.clear(), [results]);

  useEffect(() => {
    if (!showThing(results, card.id, baseId).needsRequest) return;
    let current = true;
    results.load(card.id, baseId).then(
      (result) => {
        if (current) setState({ kind: "done", ...result });
      },
      (error: unknown) => {
        if (current && !isAbort(error)) setState(tryOnErrorState(error));
      },
    );
    // Switching to another thing does not cancel this request: its picture stays ready.
    return () => {
      current = false;
    };
  }, [card.id, baseId, attempt, results]);

  const retry = useCallback(() => {
    results.forget(card.id, baseId);
    setState({ kind: "loading" });
    setAttempt((n) => n + 1);
  }, [card.id, baseId, results]);

  /** What is worn now: the first thing, then `nextMiddle` (if any), then `next` on top. */
  const wear = (nextMiddle: FeedCard | null, next: FeedCard) => {
    const middleNow = next.id === first.id ? null : nextMiddle;
    if (middleNow?.id === middle?.id && next.id === card.id) return;
    setState(shown(results, next, wornBase(first, middleNow, next)));
    setMiddle(middleNow);
    setCard(next);
    dialogRef.current?.scrollTo({ top: 0 });
  };

  /**
   * A pick of «Доповни образ»: replaces the last addon (with three things worn, the third one;
   * the middle one stays), or `first` = the first thing alone.
   */
  const show = (next: FeedCard) => {
    if (next.id === middle?.id) return;
    wear(middle, next);
  };

  const liked = favorites.some((item) => item.id === card.id);

  return createPortal(
    <TryOnDialogView
      titleId={titleId}
      productName={first.name}
      productPhotoUrl={first.photoUrl}
      addOn={
        middle !== null
          ? { name: middle.name, photoUrl: middle.photoUrl }
          : isAddOn
            ? { name: card.name, photoUrl: card.photoUrl }
            : null
      }
      onRemoveAddOn={() => (middle !== null ? wear(null, card) : show(first))}
      extraAddOn={
        middle !== null ? { name: card.name, photoUrl: card.photoUrl } : null
      }
      onRemoveExtra={() => middle !== null && wear(null, middle)}
      photoUrl={photoUrl}
      state={state}
      onClose={onClose}
      onRetry={retry}
      dialogRef={dialogRef}
      closeRef={closeRef}
      actions={
        <TryOnActionsView
          name={card.name}
          liked={liked}
          onOpen={() => setOpenCard(card)}
          onLike={() => {
            if (toggleFavorite(card, favoriteList, limit) === "limit") {
              showFavoritesLimit();
            }
          }}
        />
      }
      look={
        <CompleteTheLook
          product={first}
          extra={outfit}
          selectedId={isAddOn ? card.id : null}
          onOpen={setOpenCard}
          onPick={show}
        />
      }
      overlay={
        <TryOnCardOverlay
          product={openCard}
          onClose={() => setOpenCard(null)}
          onPick={show}
        />
      }
    />,
    document.body,
  );
}

/**
 * The open card over the window (hook-free, the tests call it in node). Its own «Приміряти»
 * closes it and picks the thing in the window under it.
 */
export function TryOnCardOverlay({
  product,
  onClose,
  onPick,
}: {
  product: FeedCard | null;
  onClose: () => void;
  onPick: (card: FeedCard) => void;
}) {
  return (
    <TryOnPickContext
      value={(card) => {
        onClose();
        onPick(card);
      }}
    >
      <ProductModal product={product} onClose={onClose} />
    </TryOnPickContext>
  );
}

/** The «base» of the picture: nothing, the first thing, or «first,middle» for three things. */
function wornBase(
  first: FeedCard,
  middle: FeedCard | null,
  card: FeedCard,
): string | undefined {
  if (card.id === first.id) return undefined;
  return middle === null
    ? first.id
    : [first.id, middle.id].join(OUTFIT_SEPARATOR);
}

/** What the window shows for a thing (on a base): its picture when already made, else «Приміряємо…». */
function shown(
  results: TryOnResults,
  card: FeedCard,
  baseProductId?: string,
): TryOnState {
  return showThing(results, card.id, baseProductId).state;
}

function isAbort(error: unknown): boolean {
  return error instanceof DOMException && error.name === "AbortError";
}

/** Under the picture: «Відкрити картку» and ♥ «Сподобалось» of the thing tried on. */
export function TryOnActionsView({
  name,
  liked,
  onOpen,
  onLike,
}: {
  name: string;
  liked: boolean;
  onOpen: () => void;
  onLike: () => void;
}) {
  return (
    <div className={styles.resultActions}>
      <button
        type="button"
        className={styles.openCard}
        aria-label={t.openCardLabel(name)}
        data-open-card=""
        onClick={onOpen}
      >
        {t.openCard}
      </button>
      <button
        type="button"
        className={styles.resultLike}
        aria-label={t.completeLookLike(name)}
        aria-pressed={liked}
        onClick={onLike}
      >
        <HeartIcon className={styles.resultLikeIcon} />
        <span>{t.resultLike}</span>
      </button>
    </div>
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
  addOn = null,
  onRemoveAddOn,
  extraAddOn = null,
  onRemoveExtra,
  actions,
  overlay,
}: {
  titleId: string;
  /** The first thing (the one «Приміряти» was pressed on): «1 · основна». */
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
  /** The thing picked in «Доповни образ», worn together with the first: «2 · доповнення». */
  addOn?: { name: string; photoUrl: string } | null;
  /** «×» on the addon: back to the first thing alone. */
  onRemoveAddOn?: () => void;
  /** «Приміряти образ»: the third thing, worn over the first two: «3 · доповнення». */
  extraAddOn?: { name: string; photoUrl: string } | null;
  /** «×» on the third thing: back to the first two. */
  onRemoveExtra?: () => void;
  /** «Відкрити картку» and ♥ under the picture (TryOnActionsView). */
  actions?: ReactNode;
  /** The open card over the window (ProductModal): inside, so Esc there closes only it. */
  overlay?: ReactNode;
}) {
  const caption = tryOnCaption(state);
  const resultName = [productName, addOn?.name, extraAddOn?.name]
    .filter((name) => name !== undefined)
    .join(" + ");
  return (
    <dialog
      ref={dialogRef}
      className={styles.dialog}
      aria-labelledby={titleId}
      data-no-swipe=""
      onCancel={(event) => {
        // Esc closes this window only, never the product modal under it.
        event.stopPropagation();
        // Esc in the open card over it («Відкрити картку») closes only that card: its
        // `cancel` comes here through the React tree and is left alone.
        if (event.target !== event.currentTarget) return;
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
        <div
          className={styles.sources}
          data-things={addOn === null ? 1 : extraAddOn === null ? 2 : 3}
        >
          <figure className={styles.source} data-thing="main">
            <div className={styles.sourcePhoto}>
              <img
                src={productPhotoUrl}
                alt={productName}
                className={styles.sourceImg}
              />
              {addOn !== null && (
                <span className={styles.thingBadge}>{t.lookMainBadge}</span>
              )}
            </div>
            <figcaption className={styles.thingName} title={productName}>
              {productName}
            </figcaption>
          </figure>
          {addOn !== null && (
            <figure className={styles.source} data-thing="addon">
              <div className={`${styles.sourcePhoto} ${styles.addOnPhoto}`}>
                <img
                  src={addOn.photoUrl}
                  alt={addOn.name}
                  className={styles.sourceImg}
                />
                <span className={styles.thingBadge}>{t.lookAddOnBadge}</span>
                {onRemoveAddOn !== undefined && (
                  <button
                    type="button"
                    className={styles.removeAddOn}
                    aria-label={t.lookRemoveAddOn}
                    title={t.lookRemoveAddOn}
                    data-remove-add-on=""
                    onClick={onRemoveAddOn}
                  >
                    <CloseIcon />
                  </button>
                )}
              </div>
              <figcaption className={styles.thingName} title={addOn.name}>
                {addOn.name}
              </figcaption>
            </figure>
          )}
          {extraAddOn !== null && (
            <figure className={styles.source} data-thing="extra">
              <div className={`${styles.sourcePhoto} ${styles.addOnPhoto}`}>
                <img
                  src={extraAddOn.photoUrl}
                  alt={extraAddOn.name}
                  className={styles.sourceImg}
                />
                <span className={styles.thingBadge}>{t.lookExtraBadge}</span>
                {onRemoveExtra !== undefined && (
                  <button
                    type="button"
                    className={styles.removeAddOn}
                    aria-label={t.lookRemoveExtra}
                    title={t.lookRemoveExtra}
                    onClick={onRemoveExtra}
                  >
                    <CloseIcon />
                  </button>
                )}
              </div>
              <figcaption className={styles.thingName} title={extraAddOn.name}>
                {extraAddOn.name}
              </figcaption>
            </figure>
          )}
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
                alt={t.tryOnResultAlt(resultName)}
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
          {actions}
        </div>
        {look}
      </div>
      {overlay}
    </dialog>
  );
}
