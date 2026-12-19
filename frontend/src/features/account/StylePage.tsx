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
  BOTTOM_SIZES,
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
import { StyleIcon } from "../../shared/style/StyleIcon";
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
import styles from "./StylePage.module.css";

/** The colours offered: the base colours of the «Колір» filter. */
const COLORS: readonly ColorKey[] = BASE_COLORS;

/** The count of the summary follows the choices this long after the last change. */
export const COUNT_DELAY_MS = 300;

type SaveStatus = "idle" | "saving" | "saved" | "failed";

/**
 * /account/style «Налаштуй стрічку під себе» as a panel with a summary: «Твоя стрічка» on the
 * left (how many published cards the choices really lift, the chips of every choice,
 * «Зберегти»), the groups as cards on the right; on a phone the summary is a bar at the bottom.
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
      <header className={styles.head}>
        <h1 id="style-title" className={styles.title}>
          {t.pageTitle}
        </h1>
        <p className={styles.intro}>{t.pageIntroShort}</p>
      </header>

      <div className={styles.layout}>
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

        <div className={styles.groups}>
          <Group title={t.brandsTitle} id="style-brands" wide>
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

          <Group title={t.colorsTitle} id="style-colors">
            <p className={styles.muted}>{t.colorsHint}</p>
            <ul className={styles.colors} aria-labelledby="style-colors">
              {COLORS.map((key) => {
                const state = colorState(draft, key);
                return (
                  <li key={key}>
                    <button
                      type="button"
                      className={styles.color}
                      data-color-state={state}
                      aria-label={t.colorAria(colorLabels[key], state)}
                      title={colorLabels[key]}
                      onClick={() => onChange(nextColorChoice(draft, key))}
                    >
                      <span
                        className={styles.swatch}
                        style={{ backgroundColor: COLOR_SWATCHES[key] }}
                      />
                      {state === "liked" && (
                        <span className={styles.colorHeart} aria-hidden="true">
                          ♥
                        </span>
                      )}
                      {state === "disliked" && (
                        <span className={styles.colorCross} aria-hidden="true">
                          ✕
                        </span>
                      )}
                    </button>
                  </li>
                );
              })}
            </ul>
          </Group>

          <Group title={t.stylesTitle} id="style-styles">
            <ul className={styles.styleCards}>
              {STYLE_KEYS.map((key) => (
                <li key={key}>
                  <button
                    type="button"
                    className={styles.styleCard}
                    aria-pressed={draft.styles.includes(key)}
                    onClick={() =>
                      onChange({ ...draft, styles: toggled(draft.styles, key) })
                    }
                  >
                    <StyleIcon style={key} className={styles.styleIcon} />
                    <span className={styles.styleName}>{t.styles[key]}</span>
                  </button>
                </li>
              ))}
            </ul>
          </Group>

          <Group title={t.sizesTitle} id="style-sizes">
            <Chips
              label={t.topSizes}
              values={TOP_SIZES}
              chosen={draft.topSizes}
              onToggle={(size) =>
                onChange({ ...draft, topSizes: toggled(draft.topSizes, size) })
              }
            />
            <Chips
              label={t.bottomSizes}
              values={BOTTOM_SIZES}
              chosen={draft.bottomSizes}
              onToggle={(size) =>
                onChange({
                  ...draft,
                  bottomSizes: toggled(draft.bottomSizes, size),
                })
              }
            />
          </Group>

          <Group title={t.budgetTitle} id="style-budget">
            <Budget draft={draft} onChange={onChange} />
          </Group>

          <Group title={t.categoriesTitle} id="style-categories">
            <Chips
              values={STYLE_CATEGORY_KEYS}
              chosen={draft.categories}
              text={(key) => categoryLabels[key]}
              onToggle={(key) =>
                onChange({
                  ...draft,
                  categories: toggled(draft.categories, key),
                })
              }
            />
          </Group>

          <Group title={t.fitsTitle} id="style-fits">
            <Chips
              values={FIT_KEYS}
              chosen={draft.fits}
              text={(key) => t.fits[key]}
              onToggle={(key) =>
                onChange({ ...draft, fits: toggled(draft.fits, key) })
              }
            />
          </Group>

          <Group title={t.occasionsTitle} id="style-occasions">
            <Chips
              values={OCCASION_KEYS}
              chosen={draft.occasions}
              text={(key) => t.occasions[key]}
              onToggle={(key) =>
                onChange({
                  ...draft,
                  occasions: toggled(draft.occasions, key),
                })
              }
            />
          </Group>
        </div>
      </div>
    </section>
  );
}

/**
 * «Твоя стрічка»: the honest count, the chips of every choice (✕ takes one out), «Зберегти» and
 * «Скинути все». Sticky beside the groups; on a phone a bar at the bottom whose chips open by tap.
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
          className={styles.chipsToggle}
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
                className={styles.chosenChip}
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
          className={styles.save}
          disabled={saving}
          onClick={onSave}
        >
          {saving ? t.saving : t.save}
        </button>
        <button
          type="button"
          className={styles.reset}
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
      <nav className={styles.links}>
        <Link to="/feed">{t.toFeed}</Link>
        {loggedIn && <Link to="/account">{t.back}</Link>}
      </nav>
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
  // A square logo with its own coloured fill (Gepur): it covers the tile; a wide one stays whole.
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
      className={styles.brandTile}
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
  wide = false,
  children,
}: {
  title: string;
  id: string;
  /** Across the whole right column (the brands). */
  wide?: boolean;
  children: ReactNode;
}) {
  return (
    <section
      className={`${styles.group} ${wide ? styles.groupWide : ""}`}
      aria-labelledby={id}
    >
      <h2 id={id} className={styles.groupTitle}>
        {title}
      </h2>
      {children}
    </section>
  );
}

function Chips<T extends string>({
  label,
  values,
  chosen,
  text = (value) => value,
  onToggle,
}: {
  label?: string;
  values: readonly T[];
  chosen: readonly string[];
  text?: (value: T) => string;
  onToggle: (value: T) => void;
}) {
  return (
    <div className={styles.row}>
      {label !== undefined && <p className={styles.rowLabel}>{label}</p>}
      <ul className={styles.chips} aria-label={label}>
        {values.map((value) => (
          <li key={value}>
            <button
              type="button"
              className={styles.chip}
              aria-pressed={chosen.includes(value)}
              onClick={() => onToggle(value)}
            >
              {text(value)}
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
}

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
    <div className={styles.budget}>
      <p className={styles.budgetValue} aria-live="polite">
        {any ? t.budgetAny : t.budgetRange(min, max)}
      </p>
      <label className={styles.slider}>
        <span>{t.budgetFrom}</span>
        <input
          type="range"
          min={BUDGET_MIN}
          max={BUDGET_MAX}
          step={BUDGET_STEP}
          value={min}
          onChange={(event) =>
            set(Math.min(Number(event.target.value), max), max)
          }
        />
      </label>
      <label className={styles.slider}>
        <span>{t.budgetTo}</span>
        <input
          type="range"
          min={BUDGET_MIN}
          max={BUDGET_MAX}
          step={BUDGET_STEP}
          value={max}
          onChange={(event) =>
            set(min, Math.max(Number(event.target.value), min))
          }
        />
      </label>
    </div>
  );
}
