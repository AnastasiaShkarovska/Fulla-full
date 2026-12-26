import { useQuery } from "@tanstack/react-query";
import {
  useId,
  useMemo,
  useState,
  type CSSProperties,
  type ReactNode,
} from "react";
import { Link } from "react-router";
import { getBrands } from "../../api/client";
import type { BrandSummary, StylePreferences } from "../../api/types";
import {
  BASE_COLORS,
  COLOR_SWATCHES,
  type ColorKey,
} from "../../shared/colors";
import { useDocumentTitle } from "../../shared/documentTitle";
import { useFeed } from "../../shared/feedQuery";
import {
  categoryLabels,
  colorLabels,
  styleTexts as t,
} from "../../shared/messages";
import { useSession } from "../../shared/session";
import {
  BOTTOM_LETTER_SIZES,
  BOTTOM_NUMBER_SIZES,
  BUDGET_MAX,
  BUDGET_MIN,
  BUDGET_STEP,
  EMPTY_STYLE,
  FIT_KEYS,
  OCCASION_KEYS,
  STYLE_CATEGORY_KEYS,
  STYLE_KEYS,
  TOP_SIZES,
  isEmptyStyle,
  toggled,
  useStylePreferences,
} from "../../shared/style/stylePreferences";
import { saveStyle } from "../../shared/style/styleSync";
import { dismissStyleOffer } from "../../shared/style/offerDismissal";
import { slideColors } from "../catalog/brandBanner";
import { brandsQueryKey } from "../catalog/BrandTiles";
import { brandKey } from "../catalog/catalog";
import {
  chosenChips,
  colorState,
  hasUnsavedChanges,
  liftedCount,
  nextColorChoice,
  useDebouncedValue,
  type ChosenChip,
} from "./stylePageModel";
import { Door, StyleHedgehog } from "./styleArt";
import styles from "./StylePage.module.css";

/** The colours offered: the base colours of the «Колір» filter. */
const COLORS: readonly ColorKey[] = BASE_COLORS;

/** The mark on these swatches is dark; on the others white. */
const LIGHT_COLORS: ReadonlySet<ColorKey> = new Set([
  "white",
  "gray",
  "beige",
  "pink",
]);

/** The count of the summary follows the choices this long after the last change. */
export const COUNT_DELAY_MS = 300;

type SaveStatus = "idle" | "saving" | "saved" | "failed";

/**
 * /account/style «Вдягни свою стрічку»: a dark stage with the hedgehog, who tries on the chosen
 * styles (nine cloths beside him), then every group in its own shape — paint blobs, brand
 * tiles, clothing tags, doors, a zip — and «Твоя стрічка», a bar kept at the bottom of the
 * screen: how many published cards the choices really lift, the chips of every choice,
 * «Зберегти».
 * Everything optional, changeable at any time. A guest's choices stay in this browser and move
 * to the account after login; a buyer's are saved on the server — by «Зберегти», as before.
 * The feed and «Усі товари» reorder by them (a soft boost, not a filter).
 */
export function StylePage() {
  useDocumentTitle(t.pageTitle);
  const saved = useStylePreferences();
  const loggedIn = useSession().data?.accountType === "BUYER";
  const brands = useQuery({ queryKey: brandsQueryKey, queryFn: getBrands });
  const feed = useFeed();
  const [draft, setDraft] = useState<StylePreferences>(saved);
  // The account's preferences arrived (the visit's sync) or another tab changed them: the form
  // shows them (React's «adjust state on a prop change» pattern, no effect).
  const [shown, setShown] = useState(saved);
  if (shown !== saved) {
    setShown(saved);
    setDraft(saved);
  }
  const [status, setStatus] = useState<SaveStatus>("idle");

  // «≈ N»: counted over the published cards of the catalogue, ~300 ms after the last change.
  const settled = useDebouncedValue(draft, COUNT_DELAY_MS);
  const items = feed.data?.items;
  const count = useMemo(() => {
    if (isEmptyStyle(settled)) return null;
    return items === undefined
      ? undefined
      : liftedCount(items, settled, brandKey);
  }, [items, settled]);

  const change = (next: StylePreferences) => {
    setDraft(next);
    setStatus("idle");
  };

  async function save(prefs: StylePreferences) {
    setStatus("saving");
    dismissStyleOffer();
    try {
      setDraft(await saveStyle(prefs, loggedIn));
      setStatus("saved");
    } catch {
      setStatus("failed");
    }
  }

  return (
    <StylePageView
      brands={brands.data}
      draft={draft}
      count={count}
      dirty={hasUnsavedChanges(draft, saved)}
      status={status}
      loggedIn={loggedIn}
      onChange={change}
      onSave={() => void save(draft)}
      onReset={() =>
        void save({ ...EMPTY_STYLE, personalFeed: draft.personalFeed })
      }
    />
  );
}

export interface StylePageViewProps {
  /** GET /api/brands; undefined while loading. */
  brands: readonly BrandSummary[] | undefined;
  draft: StylePreferences;
  /** «≈ N»: null = nothing chosen; undefined = the catalogue is still loading. */
  count: number | null | undefined;
  /** The form differs from what is saved. */
  dirty: boolean;
  status: SaveStatus;
  loggedIn: boolean;
  onChange: (prefs: StylePreferences) => void;
  onSave: () => void;
  onReset: () => void;
}

/** The page's markup (the tests render it in node). */
export function StylePageView({
  brands,
  draft,
  count,
  dirty,
  status,
  loggedIn,
  onChange,
  onSave,
  onReset,
}: StylePageViewProps) {
  const brandName = (key: string) =>
    brands?.find((brand) => brand.key === key)?.name ?? key;
  return (
    <section className={styles.page} aria-labelledby="style-title">
      <header className={styles.hero}>
        <div className={styles.head}>
          <h1 id="style-title" className={styles.title}>
            {t.pageTitle}
          </h1>
          <p className={styles.intro}>{t.pageIntroShort}</p>
          <nav className={styles.links}>
            <Link to="/feed">{t.toFeed}</Link>
            {loggedIn && <Link to="/account">{t.back}</Link>}
          </nav>
        </div>
        <StyleHedgehog chosen={draft.styles} />
        <ul className={styles.cloths} aria-label={t.stylesTitle}>
          {STYLE_KEYS.map((key) => (
            <li key={key}>
              <button
                type="button"
                className={`${styles.plain} ${styles.clothButton}`}
                aria-pressed={draft.styles.includes(key)}
                onClick={() =>
                  onChange({ ...draft, styles: toggled(draft.styles, key) })
                }
              >
                <span
                  className={styles.cloth}
                  data-cloth={key}
                  aria-hidden="true"
                />
                {t.styles[key]}
              </button>
            </li>
          ))}
        </ul>
      </header>

      <Group title={t.colorsTitle} id="style-colors" hint={t.colorsHint}>
        <ul className={styles.colors} aria-labelledby="style-colors">
          {COLORS.map((key) => {
            const state = colorState(draft, key);
            return (
              <li key={key}>
                <button
                  type="button"
                  className={`${styles.plain} ${styles.color}`}
                  data-color-state={state}
                  aria-label={t.colorAria(colorLabels[key], state)}
                  onClick={() => onChange(nextColorChoice(draft, key))}
                >
                  <span
                    className={styles.swatch}
                    style={{ backgroundColor: COLOR_SWATCHES[key] }}
                    data-light={LIGHT_COLORS.has(key) ? "" : undefined}
                    aria-hidden="true"
                  >
                    {state === "liked" ? "♥" : state === "disliked" ? "✕" : ""}
                  </span>
                  <span aria-hidden="true">{colorLabels[key]}</span>
                </button>
              </li>
            );
          })}
        </ul>
      </Group>

      <div className={styles.pair}>
        <Group title={t.brandsTitle} id="style-brands" panel>
          {brands === undefined ? (
            <p className={styles.muted}>{t.brandsLoading}</p>
          ) : (
            <ul className={styles.brands}>
              {brands.map((brand) => (
                <li key={brand.key}>
                  <BrandTile
                    brand={brand}
                    on={draft.brands.includes(brand.key)}
                    onToggle={() =>
                      onChange({
                        ...draft,
                        brands: toggled(draft.brands, brand.key),
                      })
                    }
                  />
                </li>
              ))}
            </ul>
          )}
        </Group>

        <Group title={t.sizesTitle} id="style-sizes" panel>
          <div className={styles.row}>
            <p className={styles.rowLabel}>{t.topSizes}</p>
            <Tags
              label={t.topSizes}
              values={TOP_SIZES}
              chosen={draft.topSizes}
              big
              onToggle={(size) =>
                onChange({ ...draft, topSizes: toggled(draft.topSizes, size) })
              }
            />
          </div>
          <div className={styles.row}>
            <p className={styles.rowLabel}>{t.bottomSizes}</p>
            {[BOTTOM_LETTER_SIZES, BOTTOM_NUMBER_SIZES].map((values) => (
              <Tags
                key={values[0]}
                label={t.bottomSizes}
                values={values}
                chosen={draft.bottomSizes}
                onToggle={(size) =>
                  onChange({
                    ...draft,
                    bottomSizes: toggled(draft.bottomSizes, size),
                  })
                }
              />
            ))}
          </div>
        </Group>
      </div>

      <Group title={t.occasionsTitle} id="style-occasions">
        <ul className={styles.doors} aria-labelledby="style-occasions">
          {OCCASION_KEYS.map((key) => (
            <li key={key}>
              <button
                type="button"
                className={`${styles.plain} ${styles.door}`}
                aria-pressed={draft.occasions.includes(key)}
                onClick={() =>
                  onChange({
                    ...draft,
                    occasions: toggled(draft.occasions, key),
                  })
                }
              >
                <Door occasion={key} />
                {t.occasions[key]}
              </button>
            </li>
          ))}
        </ul>
      </Group>

      <div className={styles.pair}>
        <Budget draft={draft} onChange={onChange} />

        <Group title={t.fitsTitle} id="style-fits" panel>
          <ul className={styles.fits} aria-labelledby="style-fits">
            {FIT_KEYS.map((key) => (
              <li key={key} data-fit={key}>
                <button
                  type="button"
                  className={`${styles.plain} ${styles.choice}`}
                  aria-pressed={draft.fits.includes(key)}
                  onClick={() =>
                    onChange({ ...draft, fits: toggled(draft.fits, key) })
                  }
                >
                  {t.fits[key]}
                </button>
              </li>
            ))}
          </ul>
        </Group>
      </div>

      <Group title={t.categoriesTitle} id="style-categories">
        <ul className={styles.categories} aria-labelledby="style-categories">
          {STYLE_CATEGORY_KEYS.map((key) => (
            <li key={key}>
              <button
                type="button"
                className={`${styles.plain} ${styles.choice}`}
                aria-pressed={draft.categories.includes(key)}
                onClick={() =>
                  onChange({
                    ...draft,
                    categories: toggled(draft.categories, key),
                  })
                }
              >
                {categoryLabels[key]}
              </button>
            </li>
          ))}
        </ul>
      </Group>

      <Summary
        chips={chosenChips(draft, brandName)}
        count={count}
        dirty={dirty}
        status={status}
        loggedIn={loggedIn}
        onRemove={(chip) => onChange(chip.remove(draft))}
        onSave={onSave}
        onReset={onReset}
      />
    </section>
  );
}

/**
 * «Твоя стрічка»: the honest count, the chips of every choice (✕ takes one out), «Зберегти» and
 * «Скинути все»: a bar kept at the bottom of the screen; its chips open by a tap.
 */
function Summary({
  chips,
  count,
  dirty,
  status,
  loggedIn,
  onRemove,
  onSave,
  onReset,
}: {
  chips: readonly ChosenChip[];
  count: number | null | undefined;
  dirty: boolean;
  status: SaveStatus;
  loggedIn: boolean;
  onRemove: (chip: ChosenChip) => void;
  onSave: () => void;
  onReset: () => void;
}) {
  const id = useId();
  const [open, setOpen] = useState(false);
  const saving = status === "saving";
  return (
    <aside
      className={styles.summary}
      aria-labelledby={`${id}-title`}
      data-open={open ? "" : undefined}
      data-style-summary=""
    >
      <h2 id={`${id}-title`} className={styles.summaryTitle}>
        {t.summaryTitle}
      </h2>
      <div className={styles.count} aria-live="polite">
        {count === null ? (
          <p className={styles.nothing} data-nothing-chosen="">
            {t.nothingChosen}
          </p>
        ) : count === undefined ? (
          <p className={styles.muted}>{t.counting}</p>
        ) : (
          <>
            <p className={styles.number} data-lifted-count={count}>
              {t.liftedNumber(count)}
            </p>
            <p className={styles.numberLabel}>{t.liftedLabel(count)}</p>
            <p className={styles.barCount} aria-hidden="true">
              {t.liftedBar(count)}
            </p>
          </>
        )}
      </div>

      {chips.length > 0 && (
        <button
          type="button"
          className={`${styles.plain} ${styles.chipsToggle}`}
          aria-expanded={open}
          aria-controls={`${id}-chips`}
          onClick={() => setOpen((value) => !value)}
        >
          {open ? t.hideChosen : t.showChosen} ({chips.length})
        </button>
      )}
      {chips.length > 0 && (
        <ul
          id={`${id}-chips`}
          className={styles.chosen}
          aria-label={t.chosenLabel}
        >
          {chips.map((chip) => (
            <li key={chip.id}>
              <button
                type="button"
                className={`${styles.plain} ${styles.chosenChip}`}
                data-chip-kind={chip.kind}
                aria-label={t.removeChip(chipText(chip))}
                onClick={() => onRemove(chip)}
              >
                <span aria-hidden="true">{chipShown(chip)}</span>
                <span className={styles.chipX} aria-hidden="true">
                  ✕
                </span>
              </button>
            </li>
          ))}
        </ul>
      )}

      <div className={styles.actions}>
        <button
          type="button"
          className={`${styles.plain} ${styles.save}`}
          disabled={saving}
          onClick={onSave}
        >
          {saving ? t.saving : t.save}
        </button>
        <button
          type="button"
          className={`${styles.plain} ${styles.reset}`}
          disabled={saving}
          onClick={onReset}
        >
          {t.reset}
        </button>
      </div>
      <p className={styles.status} role="status" data-save-status="">
        {status === "failed"
          ? t.saveFailed
          : dirty
            ? t.unsaved
            : status === "saved"
              ? `${t.savedMark} ${loggedIn ? t.saved : t.savedGuest}`
              : ""}
      </p>
    </aside>
  );
}

/** What a chip shows: «♥ чорний», «✕ рожевий», the name. */
function chipShown(chip: ChosenChip): string {
  if (chip.kind === "liked") return `♥ ${chip.label}`;
  if (chip.kind === "disliked") return `✕ ${chip.label}`;
  return chip.label;
}

/** What a chip says to a screen reader: «люблю чорний», «не люблю рожевий», the name. */
function chipText(chip: ChosenChip): string {
  if (chip.kind === "liked") return t.likedChip(chip.label);
  if (chip.kind === "disliked") return t.dislikedChip(chip.label);
  return chip.label;
}

/**
 * A brand tile: only the logo (the name is its aria-label and tooltip), on the brand's own
 * colour when its logo is white or on a colour (slideColors, as the catalogue's tiles); no logo
 * (or a broken one): the name as text, on one or two lines, never cut.
 */
function BrandTile({
  brand,
  on,
  onToggle,
}: {
  brand: BrandSummary;
  on: boolean;
  onToggle: () => void;
}) {
  const [broken, setBroken] = useState(false);
  // A square logo with its own coloured fill (Gepur): bigger in the tile, which has the same fill.
  const [square, setSquare] = useState(false);
  const logo = brand.logoUrl !== null && !broken ? brand.logoUrl : null;
  const fill =
    logo !== null && square && (brand.logoBackground?.startsWith("#") ?? false);
  const colors = slideColors(
    brand.key,
    logo,
    logo === null ? undefined : brand.logoBackground,
  );
  return (
    <button
      type="button"
      className={`${styles.plain} ${styles.brandTile}`}
      aria-pressed={on}
      aria-label={brand.name}
      title={brand.name}
      data-brand-tile=""
      data-logo-fill={fill ? "" : undefined}
      style={
        {
          "--tile-bg": colors.background,
          "--tile-fg": colors.foreground,
        } as CSSProperties
      }
      onClick={onToggle}
    >
      {logo !== null ? (
        <img
          className={styles.brandLogo}
          src={logo}
          alt=""
          loading="lazy"
          draggable={false}
          onError={() => setBroken(true)}
          onLoad={(event) => {
            const { naturalWidth, naturalHeight } = event.currentTarget;
            setSquare(naturalHeight > 0 && naturalWidth / naturalHeight < 1.25);
          }}
        />
      ) : (
        <span className={styles.brandText} aria-hidden="true">
          {brand.name.split("(").map((part, index) => (
            // «BEVZA(DEMO)» may wrap before the bracket, never inside a word.
            <span key={index}>
              {index > 0 && <wbr />}
              {index > 0 ? `(${part}` : part}
            </span>
          ))}
        </span>
      )}
      {on && (
        <span className={styles.tileHeart} aria-hidden="true">
          ♥
        </span>
      )}
    </button>
  );
}

function Group({
  title,
  id,
  hint,
  aside,
  panel = false,
  children,
}: {
  title: string;
  id: string;
  /** A short note beside the title. */
  hint?: string;
  /** The current value beside the title (the budget). */
  aside?: string;
  /** On a rounded cream panel. */
  panel?: boolean;
  children: ReactNode;
}) {
  return (
    <section
      className={panel ? styles.panel : styles.group}
      aria-labelledby={id}
    >
      <div className={styles.groupHead}>
        <h2 id={id} className={styles.groupTitle}>
          {title}
        </h2>
        {hint !== undefined && <p className={styles.muted}>{hint}</p>}
        {aside !== undefined && (
          <p className={styles.value} aria-live="polite">
            {aside}
          </p>
        )}
      </div>
      {children}
    </section>
  );
}

/** Sizes as clothing tags hanging on a rail. */
function Tags<T extends string>({
  label,
  values,
  chosen,
  big = false,
  onToggle,
}: {
  label: string;
  values: readonly T[];
  chosen: readonly string[];
  big?: boolean;
  onToggle: (value: T) => void;
}) {
  return (
    <ul
      className={styles.tags}
      aria-label={label}
      data-big={big ? "" : undefined}
    >
      {values.map((value) => (
        <li key={value}>
          <button
            type="button"
            className={`${styles.plain} ${styles.tag}`}
            aria-pressed={chosen.includes(value)}
            onClick={() => onToggle(value)}
          >
            {value}
          </button>
        </li>
      ))}
    </ul>
  );
}

/** «Бюджет на річ»: a zip with two sliders; between them it is done up. */
function Budget({
  draft,
  onChange,
}: {
  draft: StylePreferences;
  onChange: (prefs: StylePreferences) => void;
}) {
  const min = draft.budgetMinUah ?? BUDGET_MIN;
  const max = draft.budgetMaxUah ?? BUDGET_MAX;
  const set = (nextMin: number, nextMax: number) =>
    onChange({
      ...draft,
      budgetMinUah: nextMin <= BUDGET_MIN ? null : nextMin,
      // «до 0» is not a budget: the lowest upper limit is one step.
      budgetMaxUah:
        nextMax >= BUDGET_MAX ? null : Math.max(nextMax, BUDGET_STEP),
    });
  const any = draft.budgetMinUah === null && draft.budgetMaxUah === null;
  return (
    <Group
      title={t.budgetTitle}
      id="style-budget"
      aside={any ? t.budgetAny : t.budgetRange(min, max)}
      panel
    >
      <div
        className={styles.zip}
        role="group"
        aria-labelledby="style-budget"
        style={
          {
            "--zip-from": min / BUDGET_MAX,
            "--zip-to": max / BUDGET_MAX,
          } as CSSProperties
        }
      >
        <input
          type="range"
          aria-label={t.budgetFrom}
          min={BUDGET_MIN}
          max={BUDGET_MAX}
          step={BUDGET_STEP}
          value={min}
          // Both sliders at the right end: the lower one stays on top, so it can be moved back.
          data-top={min > BUDGET_MAX / 2 ? "" : undefined}
          onChange={(event) =>
            set(Math.min(Number(event.target.value), max), max)
          }
        />
        <input
          type="range"
          aria-label={t.budgetTo}
          min={BUDGET_MIN}
          max={BUDGET_MAX}
          step={BUDGET_STEP}
          value={max}
          onChange={(event) =>
            set(min, Math.max(Number(event.target.value), min))
          }
        />
      </div>
    </Group>
  );
}
