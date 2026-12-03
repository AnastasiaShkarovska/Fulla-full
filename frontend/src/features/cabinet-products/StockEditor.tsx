import {
  QueryClientContext,
  useMutation,
  useQuery,
  useQueryClient,
} from "@tanstack/react-query";
import { useContext, useState } from "react";
import { apiGet, apiPut, ApiError } from "../../api/client";
import type { BrandVariants, VariantInput } from "../../api/types";
import { useCheckoutEnabled } from "../../shared/appConfig";
import styles from "../../shared/cart/shop.module.css";
import { errorText, stockTexts as t } from "../../shared/messages.uk";

/** One editable row; `stock` is the input's text, "" = під замовлення. */
export interface StockRow {
  size: string;
  color: string;
  sku: string;
  stock: string;
}

export function toRows(data: BrandVariants): StockRow[] {
  return data.variants.map((v) => ({
    size: v.size,
    color: v.color,
    sku: v.sku ?? "",
    stock: v.stock === undefined ? "" : String(v.stock),
  }));
}

/** The PUT body; the backend validates again (VARIANTS_INVALID). */
export function toInputs(rows: StockRow[]): VariantInput[] {
  return rows
    .filter((r) => r.size.trim() !== "")
    .map((r) => ({
      size: r.size.trim(),
      color: r.color.trim(),
      sku: r.sku.trim() === "" ? null : r.sku.trim(),
      stock: r.stock.trim() === "" ? null : Number(r.stock),
    }));
}

/**
 * «Залишки по розмірах» on the brand's card page (ADR-0029, stage 1). Works for Draft and
 * Published cards alike: stock is not part of the card the buyer swipes, so it may change
 * without unpublishing. Hidden while checkout is off.
 */
export function StockEditor({ productId }: { productId: string }) {
  if (useContext(QueryClientContext) === undefined) return null;
  return <StockEditorInner productId={productId} />;
}

function StockEditorInner({ productId }: { productId: string }) {
  const enabled = useCheckoutEnabled();
  const queryClient = useQueryClient();
  const key = ["brand-variants", productId];
  const path = `/api/brand/products/${encodeURIComponent(productId)}/variants`;
  const variants = useQuery({
    queryKey: key,
    queryFn: () => apiGet<BrandVariants>(path),
    enabled,
  });
  if (!enabled) return null;
  if (variants.data === undefined) return <p role="status">{t.loading}</p>;
  return (
    <StockForm
      key={productId}
      initial={toRows(variants.data)}
      onSaved={(data) => queryClient.setQueryData(key, data)}
      path={path}
    />
  );
}

function StockForm({
  initial,
  onSaved,
  path,
}: {
  initial: StockRow[];
  onSaved: (data: BrandVariants) => void;
  path: string;
}) {
  const [rows, setRows] = useState<StockRow[]>(initial);
  const save = useMutation({
    mutationFn: (body: VariantInput[]) =>
      apiPut<BrandVariants>(path, { variants: body }),
    onSuccess: (data) => {
      onSaved(data);
      // The rows as the server saved them (trimmed, in its order).
      setRows(toRows(data));
    },
  });

  const update = (index: number, patch: Partial<StockRow>) => {
    save.reset();
    setRows(rows.map((r, i) => (i === index ? { ...r, ...patch } : r)));
  };

  return (
    <section className={styles.panel} aria-labelledby="stock-title">
      <h2 id="stock-title" className={styles.subtitle}>
        {t.title}
      </h2>
      <p className={styles.muted}>{t.note}</p>
      <form
        className={styles.fields}
        onSubmit={(e) => {
          e.preventDefault();
          save.mutate(toInputs(rows));
        }}
      >
        <table className={styles.table}>
          <thead>
            <tr>
              <th scope="col">{t.size}</th>
              <th scope="col">{t.sku}</th>
              <th scope="col">{t.stock}</th>
              <th scope="col" aria-label={t.removeSize} />
            </tr>
          </thead>
          <tbody>
            {rows.map((row, i) => (
              <tr key={i}>
                <td>
                  <input
                    className={styles.input}
                    aria-label={t.size}
                    maxLength={40}
                    value={row.size}
                    onChange={(e) => update(i, { size: e.target.value })}
                  />
                </td>
                <td>
                  <input
                    className={styles.input}
                    aria-label={t.sku}
                    maxLength={64}
                    value={row.sku}
                    onChange={(e) => update(i, { sku: e.target.value })}
                  />
                </td>
                <td>
                  <input
                    className={styles.input}
                    aria-label={t.stock}
                    type="number"
                    min={0}
                    max={100000}
                    inputMode="numeric"
                    value={row.stock}
                    onChange={(e) => update(i, { stock: e.target.value })}
                  />
                </td>
                <td>
                  <button
                    type="button"
                    className={styles.textButton}
                    onClick={() => setRows(rows.filter((_, j) => j !== i))}
                  >
                    {t.removeSize}
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        <div className={styles.actions}>
          <button
            type="button"
            className={styles.secondary}
            onClick={() =>
              setRows([...rows, { size: "", color: "", sku: "", stock: "" }])
            }
          >
            {t.addSize}
          </button>
          <button
            type="submit"
            className={styles.primary}
            disabled={save.isPending}
          >
            {t.save}
          </button>
        </div>
        {save.isSuccess && <p role="status">{t.saved}</p>}
        {save.error instanceof ApiError && (
          <p className={styles.problem} role="alert">
            {errorText(save.error.code)}
          </p>
        )}
      </form>
    </section>
  );
}
