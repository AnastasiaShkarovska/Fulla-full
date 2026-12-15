import { useEffect, useId, useRef, useState, type KeyboardEvent } from "react";
import { uploadImage } from "../../api/client";
import type {
  BrandCard,
  BrandProfileResponse,
  HeroMode,
} from "../../api/types";
import { heroBannerTexts as t } from "../../shared/messages";
import { BrandBannerSlideView } from "../catalog/BrandBannerSlide";
import {
  photoCandidates,
  slideColors,
  type BrandBannerSlide,
  type OwnHero,
} from "../catalog/brandBanner";
import { brandKey } from "../catalog/catalog";
import { heroPhotoCards } from "../catalog/heroSlides";
import { useBrandProducts } from "../cabinet-products/queries";
import { IMAGE_MAX_BYTES, IMAGE_MIME_TYPES } from "../../shared/validation";
import { messages } from "../../shared/messages";
import { useSaveBrandProfile } from "./api";
import {
  EMPTY_SLOT,
  HERO_MODES,
  HERO_SLOTS,
  heroSaveErrors,
  heroSlotProblems,
  heroStateOf,
  measureImage,
  slotUrl,
  toHeroBannerRequest,
  uploadedImageUrl,
  type HeroSlot,
  type HeroSlots,
  type ImageSize,
} from "./heroBanner";
import styles from "./HeroBannerField.module.css";

type Dependencies = {
  /** The natural size of a picture (tests pass their own; the browser can't load in jsdom). */
  measure?: (url: string) => Promise<ImageSize | null>;
  /** POST /api/images: the same helper as the product photos. */
  upload?: (file: File) => Promise<{ id: string }>;
};

/**
 * «БАНЕР НА ГОЛОВНІЙ» of /brand/profile (ADR-0032): the brand chooses how its slide of the home
 * page's hero carousel looks — AUTO «FULLA обере сама», WIDE «Одне горизонтальне», PAIR «Два
 * вертикальні» — adds its photos (upload, or for PAIR a photo of its Published products), sees
 * the slide in a static preview and saves it with its own «Зберегти». The sizes are checked in
 * the browser first; a photo too small or of the wrong orientation is never sent.
 */
export function HeroBannerField({
  profile,
  measure = measureImage,
  upload = uploadImage,
}: { profile: BrandProfileResponse } & Dependencies) {
  const save = useSaveBrandProfile();
  const products = useBrandProducts();
  const initial = heroStateOf(profile);
  const [mode, setMode] = useState<HeroMode>(initial.mode);
  const [slots, setSlots] = useState<HeroSlots>(initial.slots);
  const [sizes, setSizes] = useState<ReadonlyMap<string, ImageSize | null>>(
    new Map(),
  );
  const [submitErrors, setSubmitErrors] = useState<
    [string | null, string | null]
  >([null, null]);
  const [formError, setFormError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);
  const [pickerFor, setPickerFor] = useState<0 | 1 | null>(null);
  // A retry after a failed save reuses the photo that is already uploaded (like the logo).
  const [uploaded] = useState(() => new WeakMap<File, string>());
  const titleId = useId();

  // Object URLs of the chosen files are freed when the block goes away.
  const objectUrls = useRef(new Set<string>());
  useEffect(() => {
    const urls = objectUrls.current;
    return () => urls.forEach((url) => URL.revokeObjectURL(url));
  }, []);

  // Every shown photo is measured once (naturalWidth × naturalHeight).
  useEffect(() => {
    let current = true;
    for (const slot of slots) {
      const url = slotUrl(slot);
      if (url === null || sizes.has(url)) continue;
      void measure(url).then((size) => {
        if (current) setSizes((map) => new Map(map).set(url, size));
      });
    }
    return () => {
      current = false;
    };
  }, [slots, sizes, measure]);

  const live = heroSlotProblems(mode, slots, (url) => sizes.get(url));
  // A missing photo is said only after «Зберегти»; size problems as soon as they are known.
  const shownProblem = (index: 0 | 1) =>
    submitErrors[index] ?? (live[index] === t.needPhoto ? null : live[index]);

  function changed() {
    setSaved(false);
    setFormError(null);
  }

  function chooseMode(next: HeroMode) {
    setMode(next);
    setSubmitErrors([null, null]);
    changed();
  }

  function setSlot(index: 0 | 1, slot: HeroSlot) {
    setSlots((current) => {
      const next: [HeroSlot, HeroSlot] = [current[0], current[1]];
      next[index] = slot;
      return next;
    });
    setSubmitErrors((current) => {
      const next: [string | null, string | null] = [current[0], current[1]];
      next[index] = null;
      return next;
    });
    changed();
  }

  function chooseFile(index: 0 | 1, file: File) {
    const fileProblem =
      IMAGE_MIME_TYPES.includes(file.type) &&
      file.size > 0 &&
      file.size <= IMAGE_MAX_BYTES
        ? null
        : messages.IMAGE_INVALID;
    if (fileProblem !== null) {
      setSubmitErrors((current) => {
        const next: [string | null, string | null] = [current[0], current[1]];
        next[index] = fileProblem;
        return next;
      });
      return;
    }
    const previewUrl =
      typeof URL.createObjectURL === "function"
        ? URL.createObjectURL(file)
        : "";
    if (previewUrl !== "") objectUrls.current.add(previewUrl);
    setSlot(index, { kind: "file", file, previewUrl });
  }

  async function finalUrl(slot: HeroSlot): Promise<string | null> {
    if (slot.kind === "empty") return null;
    if (slot.kind === "url") return slot.url;
    const known = uploaded.get(slot.file);
    if (known !== undefined) return known;
    const image = await upload(slot.file);
    const url = uploadedImageUrl(image.id);
    uploaded.set(slot.file, url);
    return url;
  }

  async function onSave() {
    if (saving) return;
    setFormError(null);
    setSaved(false);
    // Sizes not measured yet are measured now: nothing is sent unchecked.
    const measured = new Map(sizes);
    for (let index = 0; index < HERO_SLOTS[mode]; index += 1) {
      const url = slotUrl(slots[index]!);
      if (url !== null && !measured.has(url)) {
        measured.set(url, await measure(url));
      }
    }
    setSizes(measured);
    const problems = heroSlotProblems(mode, slots, (url) => measured.get(url));
    setSubmitErrors(problems);
    if (problems.some((problem) => problem !== null)) return;
    setSaving(true);
    try {
      const urls: [string | null, string | null] = [
        HERO_SLOTS[mode] >= 1 ? await finalUrl(slots[0]) : null,
        HERO_SLOTS[mode] >= 2 ? await finalUrl(slots[1]) : null,
      ];
      const result = await save.mutateAsync(
        toHeroBannerRequest(profile, mode, urls),
      );
      const state = heroStateOf(result);
      setMode(state.mode);
      setSlots(state.slots);
      setSaved(true);
    } catch (error) {
      const texts = heroSaveErrors(error);
      setSubmitErrors(texts.slots);
      setFormError(texts.form);
    } finally {
      setSaving(false);
    }
  }

  const published = (products.data ?? []).filter(
    (card) =>
      card.status === "PUBLISHED" &&
      typeof card.photoUrl === "string" &&
      card.photoUrl.trim() !== "",
  );

  return (
    <section className={styles.card} aria-labelledby={titleId}>
      <header className={styles.header}>
        <h2 id={titleId} className={styles.title}>
          {t.title}
        </h2>
        <p className={styles.subtitle}>{t.subtitle}</p>
      </header>

      <ModeChooser mode={mode} onChoose={chooseMode} />

      {mode === "AUTO" ? (
        <p className={styles.hint}>{t.autoHint}</p>
      ) : (
        <div className={styles.slots} data-mode={mode}>
          {([0, 1] as const)
            .filter((index) => index < HERO_SLOTS[mode])
            .map((index) => (
              <PhotoSlot
                key={index}
                index={index}
                label={mode === "WIDE" ? t.slotWide : t.slotPair(index + 1)}
                shape={mode === "WIDE" ? "landscape" : "portrait"}
                slot={slots[index]}
                problem={shownProblem(index)}
                canPick={mode === "PAIR"}
                onFile={(file) => chooseFile(index, file)}
                onPick={() => setPickerFor(index)}
                onRemove={() => setSlot(index, EMPTY_SLOT)}
              />
            ))}
        </div>
      )}

      <div className={styles.previewBlock}>
        <h3 className={styles.previewTitle}>{t.previewTitle}</h3>
        <p className={styles.hint}>{t.previewHint}</p>
        <div className={styles.preview} inert>
          <BrandBannerSlideView
            slide={previewSlide(profile, published, mode, slots)}
          />
        </div>
      </div>

      <button
        type="button"
        className={styles.submit}
        disabled={saving}
        onClick={() => void onSave()}
      >
        {saving ? t.saving : t.save}
      </button>
      {formError !== null && (
        <p className={styles.error} role="alert">
          {formError}
        </p>
      )}
      {saved && (
        <p className={styles.success} role="status">
          {t.saved}
        </p>
      )}

      {pickerFor !== null && (
        <ProductPhotoPicker
          products={published}
          onPick={(url) => {
            setSlot(pickerFor, { kind: "url", url });
            setPickerFor(null);
          }}
          onClose={() => setPickerFor(null)}
        />
      )}
    </section>
  );
}

/**
 * A key on a mode card (a radio group): ← ↑ the previous card, → ↓ the next (round and round),
 * Home / End the first / last, Space / Enter this one; any other key: null.
 */
export function modeIndexForKey(
  key: string,
  index: number,
  count: number,
): number | null {
  const last = count - 1;
  if (key === "ArrowRight" || key === "ArrowDown") {
    return index === last ? 0 : index + 1;
  }
  if (key === "ArrowLeft" || key === "ArrowUp") {
    return index === 0 ? last : index - 1;
  }
  if (key === "Home") return 0;
  if (key === "End") return last;
  if (key === " " || key === "Enter") return index;
  return null;
}

/**
 * The three cards in a row: role="radiogroup" / role="radio", one tab stop (the chosen card);
 * ← → ↑ ↓ move the choice, Home / End jump, Space / Enter choose the focused card.
 */
export function ModeChooser({
  mode,
  onChoose,
}: {
  mode: HeroMode;
  onChoose: (mode: HeroMode) => void;
}) {
  const refs = useRef<(HTMLDivElement | null)[]>([]);

  function move(event: KeyboardEvent<HTMLDivElement>, index: number) {
    const target = modeIndexForKey(event.key, index, HERO_MODES.length);
    if (target === null) return;
    event.preventDefault();
    onChoose(HERO_MODES[target]!);
    refs.current[target]?.focus();
  }

  return (
    <div role="radiogroup" aria-label={t.modesLabel} className={styles.modes}>
      {HERO_MODES.map((value, index) => {
        const checked = value === mode;
        const captionId = `hero-mode-${value}-caption`;
        return (
          <div
            key={value}
            ref={(element) => {
              refs.current[index] = element;
            }}
            role="radio"
            aria-checked={checked}
            aria-describedby={captionId}
            tabIndex={checked ? 0 : -1}
            className={styles.mode}
            data-checked={checked ? "" : undefined}
            onClick={() => onChoose(value)}
            onKeyDown={(event) => move(event, index)}
          >
            <span className={styles.modeName}>{t.modes[value].name}</span>
            <span
              className={styles.scheme}
              data-mode={value}
              aria-hidden="true"
            >
              <span className={styles.schemePanel} />
              <span className={styles.schemePhotos}>
                {value === "WIDE" ? (
                  <span className={styles.schemeWide} />
                ) : (
                  <>
                    <span className={styles.schemeCard} />
                    <span className={styles.schemeCard} />
                  </>
                )}
              </span>
            </span>
            <span id={captionId} className={styles.modeCaption}>
              {t.modes[value].caption}
            </span>
          </div>
        );
      })}
    </div>
  );
}

/** One photo slot: the preview, «Завантажити» / «Замінити», «Обрати з моїх товарів», «×». */
function PhotoSlot({
  index,
  label,
  shape,
  slot,
  problem,
  canPick,
  onFile,
  onPick,
  onRemove,
}: {
  index: 0 | 1;
  label: string;
  shape: "landscape" | "portrait";
  slot: HeroSlot;
  problem: string | null;
  canPick: boolean;
  onFile: (file: File) => void;
  onPick: () => void;
  onRemove: () => void;
}) {
  const inputId = `hero-photo-${index}`;
  const errorId = `hero-photo-${index}-error`;
  const url = slotUrl(slot);
  return (
    <div className={styles.slot} data-shape={shape}>
      <span className={styles.slotLabel}>{label}</span>
      <div className={styles.slotPreview}>
        {url !== null && url !== "" ? (
          <img src={url} alt={t.photoAlt(label)} referrerPolicy="no-referrer" />
        ) : (
          <span className={styles.slotEmpty}>
            {url === "" ? label : t.slotEmpty}
          </span>
        )}
        {url !== null && (
          <button
            type="button"
            className={styles.slotRemove}
            aria-label={t.removeLabel(label)}
            title={t.remove}
            onClick={onRemove}
          >
            ×
          </button>
        )}
      </div>
      <div className={styles.slotActions}>
        {/* The file input is the label's: one tab stop, the system file dialog. */}
        <label htmlFor={inputId} className={styles.slotButton}>
          {url !== null ? t.replace : canPick ? t.uploadShort : t.upload}
        </label>
        <input
          id={inputId}
          className={styles.fileInput}
          type="file"
          accept={IMAGE_MIME_TYPES.join(",")}
          aria-invalid={problem !== null ? true : undefined}
          aria-describedby={problem !== null ? errorId : undefined}
          onChange={(event) => {
            const file = event.target.files?.[0];
            event.target.value = "";
            if (file) onFile(file);
          }}
        />
        {canPick && (
          <button type="button" className={styles.slotButton} onClick={onPick}>
            {t.pickFromProducts}
          </button>
        )}
      </div>
      {problem !== null && (
        <p id={errorId} className={styles.error} role="alert">
          {problem}
        </p>
      )}
    </div>
  );
}

/** «Обрати з моїх товарів»: a window with the photos of the brand's Published products. */
function ProductPhotoPicker({
  products,
  onPick,
  onClose,
}: {
  products: readonly BrandCard[];
  onPick: (url: string) => void;
  onClose: () => void;
}) {
  const titleId = useId();
  const dialogRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    dialogRef.current
      ?.querySelector<HTMLElement>("button")
      ?.focus({ preventScroll: true });
  }, []);
  return (
    <div
      className={styles.pickerBackdrop}
      onClick={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        className={styles.picker}
        onKeyDown={(event) => {
          if (event.key === "Escape") {
            event.stopPropagation();
            onClose();
          }
        }}
      >
        <div className={styles.pickerHeader}>
          <h3 id={titleId} className={styles.previewTitle}>
            {t.pickerTitle}
          </h3>
          <button
            type="button"
            className={styles.pickerClose}
            aria-label={t.pickerClose}
            onClick={onClose}
          >
            ×
          </button>
        </div>
        {products.length === 0 ? (
          <p className={styles.hint}>{t.pickerEmpty}</p>
        ) : (
          <ul className={styles.pickerGrid}>
            {products.map((card) => (
              <li key={card.id}>
                <button
                  type="button"
                  className={styles.pickerItem}
                  aria-label={t.pickerPhotoLabel(card.name)}
                  onClick={() => onPick(card.photoUrl)}
                >
                  <img
                    src={card.photoUrl}
                    alt=""
                    loading="lazy"
                    referrerPolicy="no-referrer"
                  />
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}

/**
 * The slide of the preview, as the home page would build it: AUTO from the brand's Published
 * products (heroPhotoCards, the carousel's own choice), WIDE / PAIR with the slots' photos once
 * the mode has all of them (else AUTO, as the home page falls back).
 */
export function previewSlide(
  profile: BrandProfileResponse,
  published: readonly BrandCard[],
  mode: HeroMode,
  slots: HeroSlots,
): BrandBannerSlide {
  const label = profile.name ?? "";
  const key = brandKey(label);
  const urls = slots.map(slotUrl).filter((url): url is string => !!url);
  const own: OwnHero | null =
    mode === "WIDE" && urls.length >= 1
      ? { layout: "wide", photos: urls.slice(0, 1) }
      : mode === "PAIR" && slotUrl(slots[0]) && slotUrl(slots[1])
        ? { layout: "pair", photos: urls.slice(0, 2) }
        : null;
  return {
    key,
    label,
    count: published.length,
    ...slideColors(key, null, undefined),
    photos: photoCandidates(
      undefined,
      heroPhotoCards(published).map((card) => card.photoUrl),
    ),
    collection: null,
    eagerPhoto: true,
    own,
  };
}
