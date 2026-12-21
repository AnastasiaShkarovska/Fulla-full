import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { apiDelete, apiGet, apiPut } from "../../api/client";
import type {
  MeasurementValues,
  SavedMeasurements,
  TailoringSettings,
} from "../../api/types";
import { useCheckoutEnabled } from "../appConfig";
import { useSession } from "../session";

/** «Мої мірки» (api.md §2.8): only a logged-in buyer has them. */
export const myMeasurementsKey = ["me", "measurements"] as const;

export function getMyMeasurements(): Promise<SavedMeasurements> {
  return apiGet<SavedMeasurements>("/api/me/measurements");
}

export function saveMyMeasurements(
  measurements: MeasurementValues,
): Promise<SavedMeasurements> {
  return apiPut<SavedMeasurements>("/api/me/measurements", { measurements });
}

export function deleteMyMeasurements(): Promise<void> {
  return apiDelete<void>("/api/me/measurements");
}

/** True for a logged-in buyer (the saved measurements and «Зберегти мірки в профілі»). */
export function useIsBuyer(): boolean {
  return useSession().data?.accountType === "BUYER";
}

/** The buyer's saved measurements; never asked for a guest or while checkout is off. */
export function useMyMeasurements() {
  const isBuyer = useIsBuyer();
  const enabled = useCheckoutEnabled();
  return useQuery({
    queryKey: myMeasurementsKey,
    queryFn: getMyMeasurements,
    enabled: isBuyer && enabled,
    retry: false,
  });
}

export function useSaveMyMeasurements() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: saveMyMeasurements,
    onSuccess: (saved) => client.setQueryData(myMeasurementsKey, saved),
  });
}

export function useDeleteMyMeasurements() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: deleteMyMeasurements,
    onSuccess: () =>
      client.setQueryData<SavedMeasurements>(myMeasurementsKey, {
        measurements: {},
      }),
  });
}

/** The cabinet: a card's «Пошиття під мірки». */
export function tailoringKey(productId: string) {
  return ["brand", "tailoring", productId] as const;
}

export function getTailoring(productId: string): Promise<TailoringSettings> {
  return apiGet<TailoringSettings>(
    `/api/brand/products/${encodeURIComponent(productId)}/tailoring`,
  );
}

export function saveTailoring(
  productId: string,
  settings: TailoringSettings,
): Promise<TailoringSettings> {
  return apiPut<TailoringSettings>(
    `/api/brand/products/${encodeURIComponent(productId)}/tailoring`,
    settings,
  );
}
