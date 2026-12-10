import { useQuery } from "@tanstack/react-query";
import { useState, type ReactNode } from "react";
import { Link } from "react-router";
import { getBrands } from "../../api/client";
import type { StylePreferences } from "../../api/types";
import {
  BASE_COLORS,
  COLOR_SWATCHES,
  type ColorKey,
} from "../../shared/colors";
import { useDocumentTitle } from "../../shared/documentTitle";
import {
  categoryLabels,
  colorLabels,
  styleTexts as t,
} from "../../shared/messages.uk";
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
  toggled,
  useStylePreferences,
  withColorChoice,
} from "../../shared/style/stylePreferences";
import { StyleIcon } from "../../shared/style/StyleIcon";
import { saveStyle } from "../../shared/style/styleSync";
import { dismissStyleOffer } from "../../shared/style/offerDismissal";
import { brandsQueryKey } from "../catalog/BrandTiles";
import styles from "./StylePage.module.css";

/** The colours offered: the base colours of the «Колір» filter. */
const COLORS: readonly ColorKey[] = BASE_COLORS;

/**
 * /account/style «Налаштуй стрічку під себе»: everything optional, changeable at any time. A
 * guest's choices stay in this browser and move to the account after login; a buyer's are
 * saved on the server. The feed and «Усі товари» reorder at once (a soft boost, not a filter).
 */
export function StylePage() {
  useDocumentTitle(t.pageTitle);
  const saved = useStylePreferences();
  const loggedIn = useSession().data?.accountType === "BUYER";
  const brands = useQuery({ queryKey: brandsQueryKey, queryFn: getBrands });
  const [draft, setDraft] = useState<StylePreferences>(saved);
  // The account's preferences arrived (the visit's sync) or another tab changed them: the form
  // shows them (React's «adjust state on a prop change» pattern, no effect).
  const [shown, setShown] = useState(saved);
  if (shown !== saved) {
    setShown(saved);
    setDraft(saved);
  }
  const [status, setStatus] = useState<"idle" | "saving" | "saved" | "failed">(
    "idle",
  );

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
    <section className={styles.page} aria-labelledby="style-title">
      <div className={styles.card}>
        <h1 id="style-title" className={styles.title}>
          {t.pageTitle}
        </h1>
        <p className={styles.intro}>{t.pageIntro}</p>

        <Group title={t.brandsTitle} id="style-brands">
          {brands.data === undefined ? (
            <p className={styles.muted}>{t.brandsLoading}</p>
          ) : (
            <ul className={styles.brands}>
              {brands.data.map((brand) => {
                const on = draft.brands.includes(brand.key);
                return (
                  <li key={brand.key}>
                    <button
                      type="button"
                      className={styles.brand}
                      aria-pressed={on}
                      onClick={() =>
                        change({
                          ...draft,
                          brands: toggled(draft.brands, brand.key),
                        })
                      }
                    >
                      <span className={styles.logo} aria-hidden="true">
                        {brand.logoUrl !== null ? (
                          <img src={brand.logoUrl} alt="" loading="lazy" />
                        ) : (
                          brand.name.slice(0, 1).toLocaleUpperCase("uk")
                        )}
                      </span>
                      <span className={styles.brandName}>{brand.name}</span>
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
        </Group>

        <Group title={t.colorsTitle} id="style-colors">
          <ColorRow
            label={t.colorsLike}
            chosen={draft.colors}
            onToggle={(key) => change(withColorChoice(draft, key, "colors"))}
          />
          <ColorRow
            label={t.colorsDislike}
            hint={t.colorsDislikeHint}
            chosen={draft.dislikedColors}
            disliked
            onToggle={(key) =>
              change(withColorChoice(draft, key, "dislikedColors"))
            }
          />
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
                    change({ ...draft, styles: toggled(draft.styles, key) })
                  }
                >
                  <StyleIcon style={key} className={styles.styleIcon} />
                  <span>{t.styles[key]}</span>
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
              change({ ...draft, topSizes: toggled(draft.topSizes, size) })
            }
          />
          <Chips
            label={t.bottomSizes}
            values={BOTTOM_SIZES}
            chosen={draft.bottomSizes}
            onToggle={(size) =>
              change({
                ...draft,
                bottomSizes: toggled(draft.bottomSizes, size),
              })
            }
          />
        </Group>

        <Group title={t.budgetTitle} id="style-budget">
          <Budget draft={draft} onChange={change} />
        </Group>

        <Group title={t.categoriesTitle} id="style-categories">
          <Chips
            values={STYLE_CATEGORY_KEYS}
            chosen={draft.categories}
            text={(key) => categoryLabels[key]}
            onToggle={(key) =>
              change({ ...draft, categories: toggled(draft.categories, key) })
            }
          />
        </Group>

        <Group title={t.fitsTitle} id="style-fits">
          <Chips
            values={FIT_KEYS}
            chosen={draft.fits}
            text={(key) => t.fits[key]}
            onToggle={(key) =>
              change({ ...draft, fits: toggled(draft.fits, key) })
            }
          />
        </Group>

        <Group title={t.occasionsTitle} id="style-occasions">
          <Chips
            values={OCCASION_KEYS}
            chosen={draft.occasions}
            text={(key) => t.occasions[key]}
            onToggle={(key) =>
              change({ ...draft, occasions: toggled(draft.occasions, key) })
            }
          />
        </Group>

        <div className={styles.actions}>
          <button
            type="button"
            className={styles.save}
            disabled={status === "saving"}
            onClick={() => void save(draft)}
          >
            {status === "saving" ? t.saving : t.save}
          </button>
          <button
            type="button"
            className={styles.reset}
            disabled={status === "saving"}
            onClick={() =>
              void save({ ...EMPTY_STYLE, personalFeed: draft.personalFeed })
            }
          >
            {t.reset}
          </button>
        </div>
        <p className={styles.status} role="status">
          {status === "saved" && (loggedIn ? t.saved : t.savedGuest)}
          {status === "failed" && t.saveFailed}
        </p>
        <nav className={styles.links}>
          <Link to="/feed">{t.toFeed}</Link>
          {loggedIn && <Link to="/account">{t.back}</Link>}
        </nav>
      </div>
    </section>
  );
}

function Group({
  title,
  id,
  children,
}: {
  title: string;
  id: string;
  children: ReactNode;
}) {
  return (
    <section className={styles.group} aria-labelledby={id}>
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

function ColorRow({
  label,
  hint,
  chosen,
  disliked = false,
  onToggle,
}: {
  label: string;
  hint?: string;
  chosen: readonly string[];
  disliked?: boolean;
  onToggle: (key: ColorKey) => void;
}) {
  return (
    <div className={styles.row}>
      <p className={styles.rowLabel}>{label}</p>
      {hint !== undefined && <p className={styles.muted}>{hint}</p>}
      <ul className={styles.colors} aria-label={label}>
        {COLORS.map((key) => (
          <li key={key}>
            <button
              type="button"
              className={`${styles.color} ${disliked ? styles.dislike : ""}`}
              aria-pressed={chosen.includes(key)}
              aria-label={`${label}: ${colorLabels[key]}`}
              title={colorLabels[key]}
              onClick={() => onToggle(key)}
            >
              <span
                className={styles.swatch}
                style={{ backgroundColor: COLOR_SWATCHES[key] }}
              />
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
