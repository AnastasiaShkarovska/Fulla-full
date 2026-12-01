/**
 * DEV ONLY: the fit editor of «Гардероб їжачка» (/account/hedgehog). Loaded by
 * HedgehogWardrobePage only behind `import.meta.env.DEV`, so a production build never contains
 * it (checked by fitEditor.build.test.ts). Its texts are a developer tool, so they live here and
 * not in messages.uk.ts.
 *
 * For a worn overlay on the current body (the plain hedgehog or the worn costume): shift X/Y
 * and scale in % of the canvas, rotation in degrees, layer. Every change is drawn at once on
 * the big hedgehog. «Скопіювати налаштування» copies the item's `fits` (every body) as JSON
 * for the catalogue (shared/avatar/wardrobe.ts); «Скинути» returns this body to the catalogue.
 */
import { useState } from "react";
import {
  bodyOf,
  findItem,
  fitOf,
  fitsJson,
  itemName,
  normalizeItems,
  type Fit,
  type FitOverrides,
  type OverlayItem,
} from "../../shared/avatar/wardrobe";
import styles from "./FitEditor.module.css";

/** The marker a production-build test looks for: never in the built app. */
export const FIT_EDITOR_MARKER = "fit-editor";

interface FitEditorProps {
  items: readonly string[];
  fits: FitOverrides;
  onChange: (fits: FitOverrides) => void;
}

interface Control {
  key: "x" | "y" | "scale" | "rotate";
  label: string;
  min: number;
  max: number;
  step: number;
}

const CONTROLS: readonly Control[] = [
  { key: "x", label: "Зсув X, %", min: -50, max: 100, step: 0.5 },
  { key: "y", label: "Зсув Y, %", min: -50, max: 100, step: 0.5 },
  { key: "scale", label: "Масштаб, %", min: 5, max: 200, step: 0.5 },
  { key: "rotate", label: "Поворот, °", min: -180, max: 180, step: 0.5 },
];

const LAYERS = [
  { value: 1, label: "Поверх інших речей" },
  { value: 0, label: "За порядком слотів" },
  { value: -1, label: "Під іншими речами" },
] as const;

/** The overrides with one item's fit on one body replaced. */
export function withFit(
  fits: FitOverrides,
  itemId: string,
  bodyId: string,
  fit: Fit,
): FitOverrides {
  return { ...fits, [itemId]: { ...fits[itemId], [bodyId]: fit } };
}

/** The overrides without one item's change on one body (back to the catalogue). */
export function withoutFit(
  fits: FitOverrides,
  itemId: string,
  bodyId: string,
): FitOverrides {
  const rest = Object.fromEntries(
    Object.entries(fits[itemId] ?? {}).filter(([body]) => body !== bodyId),
  );
  return { ...fits, [itemId]: rest };
}

/** The worn overlays, in drawing order. */
function wornOverlays(items: readonly string[]): OverlayItem[] {
  return normalizeItems(items)
    .map(findItem)
    .filter((item): item is OverlayItem => item?.kind === "overlay");
}

export default function FitEditor({ items, fits, onChange }: FitEditorProps) {
  const [open, setOpen] = useState(false);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [copied, setCopied] = useState<string | null>(null);

  const overlays = wornOverlays(items);
  const item =
    overlays.find((overlay) => overlay.id === selectedId) ?? overlays[0];
  const bodyId = bodyOf(items);
  const fit = item === undefined ? undefined : fitOf(item, bodyId, fits);
  const changed = item !== undefined && fits[item.id]?.[bodyId] !== undefined;

  const set = (next: Fit) => {
    if (item !== undefined) onChange(withFit(fits, item.id, bodyId, next));
  };

  const copy = async (text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopied("Скопійовано.");
    } catch {
      setCopied("Буфер обміну недоступний: скопіюйте з поля нижче.");
    }
  };

  return (
    <div className={styles.editor} data-testid={FIT_EDITOR_MARKER}>
      <button
        type="button"
        className={styles.toggle}
        aria-expanded={open}
        onClick={() => setOpen(!open)}
      >
        Налаштувати посадку
      </button>
      {open && (
        <div className={styles.panel}>
          <p className={styles.note}>
            Лише для розробки. Основа:{" "}
            <b>{bodyId === "base" ? "базовий їжачок" : itemName(bodyId)}</b> (
            {bodyId}). Щоб налаштувати річ на іншому костюмі, вдягніть його.
          </p>
          {item === undefined || fit === undefined ? (
            <p className={styles.note}>
              Вдягніть шапку або шарф, які можна носити на цій основі.
            </p>
          ) : (
            <>
              <label className={styles.row}>
                <span>Річ</span>
                <select
                  value={item.id}
                  onChange={(event) => setSelectedId(event.target.value)}
                >
                  {overlays.map((overlay) => (
                    <option key={overlay.id} value={overlay.id}>
                      {itemName(overlay.id)} ({overlay.id})
                    </option>
                  ))}
                </select>
              </label>
              {CONTROLS.map((control) => (
                <label key={control.key} className={styles.row}>
                  <span>{control.label}</span>
                  <input
                    type="range"
                    min={control.min}
                    max={control.max}
                    step={control.step}
                    value={fit[control.key]}
                    onChange={(event) =>
                      set({ ...fit, [control.key]: Number(event.target.value) })
                    }
                  />
                  <input
                    type="number"
                    className={styles.number}
                    step={control.step}
                    value={fit[control.key]}
                    onChange={(event) => {
                      const value = Number(event.target.value);
                      if (Number.isFinite(value))
                        set({ ...fit, [control.key]: value });
                    }}
                  />
                </label>
              ))}
              <label className={styles.row}>
                <span>Шар</span>
                <select
                  value={fit.layer ?? 0}
                  onChange={(event) =>
                    set({ ...fit, layer: Number(event.target.value) })
                  }
                >
                  {LAYERS.map((layer) => (
                    <option key={layer.value} value={layer.value}>
                      {layer.label}
                    </option>
                  ))}
                </select>
              </label>
              <div className={styles.actions}>
                <button
                  type="button"
                  onClick={() => void copy(fitsJson(item, fits))}
                >
                  Скопіювати налаштування
                </button>
                <button
                  type="button"
                  disabled={!changed}
                  onClick={() => onChange(withoutFit(fits, item.id, bodyId))}
                >
                  Скинути
                </button>
              </div>
              <p className={styles.note} role="status">
                {copied ?? ""}
              </p>
              <textarea
                className={styles.json}
                readOnly
                rows={10}
                value={fitsJson(item, fits)}
                aria-label="JSON посадки для каталогу"
              />
            </>
          )}
        </div>
      )}
    </div>
  );
}
