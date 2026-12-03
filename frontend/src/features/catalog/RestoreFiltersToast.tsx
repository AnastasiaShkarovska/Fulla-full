import { useEffect, useRef, useState } from "react";
import { CloseIcon } from "../../shared/icons";
import { catalogTexts as t } from "../../shared/messages.uk";
import { browserStorage } from "../../shared/storage";
import type { CatalogFilters } from "./catalog";
import { createCountdown, type Countdown } from "./countdown";
import { filterParams, markOffered, wasOffered } from "./filterState";
import styles from "./RestoreFiltersToast.module.css";

/** How long the toast stays by itself (paused while the pointer or the focus is in it). */
export const TOAST_MS = 6000;
/** The fade in and out (CSS has the same 200ms). */
export const TOAST_FADE_MS = 200;

interface RestoreFiltersToastProps {
  /** The remembered filters to offer (useCatalogFilters' toRestore); null = nothing to offer. */
  filters: CatalogFilters | null;
  /** «Повернути фільтри: Gepur, Розмір S» (restoreLabel). */
  label: string;
  /** False while the catalogue loads: the labels would not be known yet. */
  ready: boolean;
  onRestore: () => void;
}

/**
 * «Повернути фільтри: …» as a short toast at the bottom of / and /feed: shown once when the page
 * is opened without the filters that were on before, gone after 6 s, «Повернути» or ✕. The
 * remembered filters are marked as offered when it shows, so a reload or «Назад» does not bring
 * it back; it comes again only after filters are applied and dropped anew (filterState.ts).
 */
export function RestoreFiltersToast({
  filters,
  label,
  ready,
  onRestore,
}: RestoreFiltersToastProps) {
  const key = filters === null ? null : filterParams(filters).toString();
  // The filters this toast is offering in this visit, decided during render (state adjusted
  // during render): the page's first render shows it, also without effects.
  const [offering, setOffering] = useState<string | null>(null);
  const [closed, setClosed] = useState<string | null>(null);
  const [leaving, setLeaving] = useState(false);
  // Filters applied while it was up (or other ones saved since): start over for the next ones.
  if (offering !== null && key !== offering) {
    setOffering(null);
    setLeaving(false);
  }
  if (
    offering === null &&
    key !== null &&
    filters !== null &&
    ready &&
    closed !== key &&
    !wasOffered(browserStorage(), filters)
  ) {
    setOffering(key);
  }
  const visible = offering !== null && offering === key && closed !== key;

  // Shown: never again for the same filters (reload, «Назад», another page).
  useEffect(() => {
    if (visible && filters !== null) markOffered(browserStorage(), filters);
  }, [visible, filters]);

  const countdown = useRef<Countdown | null>(null);
  const close = () => {
    if (leaving) return;
    countdown.current?.cancel();
    setLeaving(true);
  };
  useEffect(() => {
    if (!visible || leaving) return;
    const timer = createCountdown(TOAST_MS, () => setLeaving(true));
    countdown.current = timer;
    return () => timer.cancel();
  }, [visible, leaving]);
  useEffect(() => {
    if (!leaving) return;
    const timer = setTimeout(() => {
      setClosed(offering);
      setLeaving(false);
    }, TOAST_FADE_MS);
    return () => clearTimeout(timer);
  }, [leaving, offering]);

  if (!visible) return null;
  return (
    <RestoreFiltersToastView
      label={label}
      leaving={leaving}
      onRestore={() => {
        onRestore();
        close();
      }}
      onClose={close}
      onPause={() => countdown.current?.pause()}
      onResume={() => countdown.current?.resume()}
    />
  );
}

interface RestoreFiltersToastViewProps {
  label: string;
  leaving?: boolean;
  onRestore: () => void;
  onClose: () => void;
  onPause?: () => void;
  onResume?: () => void;
}

/** Hook-free markup (rendered by the tests without a DOM). */
export function RestoreFiltersToastView({
  label,
  leaving = false,
  onRestore,
  onClose,
  onPause,
  onResume,
}: RestoreFiltersToastViewProps) {
  return (
    <div
      className={styles.toast}
      role="status"
      data-leaving={leaving}
      onMouseEnter={onPause}
      onMouseLeave={onResume}
      onFocus={onPause}
      onBlur={onResume}
      onKeyDown={(event) => {
        if (event.key === "Escape") onClose();
      }}
    >
      <span className={styles.text}>{label}</span>
      <button
        type="button"
        className={styles.restore}
        aria-label={label}
        onClick={onRestore}
      >
        {t.restoreFiltersAction}
      </button>
      <button
        type="button"
        className={styles.close}
        aria-label={t.restoreFiltersClose}
        onClick={onClose}
      >
        <CloseIcon />
      </button>
    </div>
  );
}
