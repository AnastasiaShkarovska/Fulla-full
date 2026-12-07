import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { apiGet, apiPut } from "../../api/client";
import type { DeliveryProfile, DeliveryProfileRequest } from "../../api/types";
import { useBuyerSession } from "../buyerSession";

/** The saved «Дані для доставки» of the buyer `buyerId` (another buyer = another entry). */
export const deliveryProfileQueryKey = (buyerId: string) =>
  ["buyer", "delivery-profile", buyerId] as const;

/** GET /api/me/delivery-profile: the profile, or null when there is none yet (204). */
export async function getDeliveryProfile(): Promise<DeliveryProfile | null> {
  const profile = await apiGet<DeliveryProfile | undefined>(
    "/api/me/delivery-profile",
  );
  return profile ?? null;
}

export function putDeliveryProfile(
  body: DeliveryProfileRequest,
): Promise<DeliveryProfile> {
  return apiPut<DeliveryProfile>("/api/me/delivery-profile", body);
}

/**
 * The logged-in buyer's profile (/account, /checkout); never asked for a guest. `data`:
 * undefined while loading, null = none saved yet.
 */
export function useDeliveryProfile() {
  const { buyer } = useBuyerSession();
  return useQuery({
    queryKey: deliveryProfileQueryKey(buyer?.id ?? ""),
    queryFn: getDeliveryProfile,
    enabled: buyer !== null,
    staleTime: 60_000,
  });
}

/** Saves the profile; the answer replaces the cached one. */
export function useSaveDeliveryProfile() {
  const queryClient = useQueryClient();
  const { buyer } = useBuyerSession();
  return useMutation({
    mutationFn: putDeliveryProfile,
    onSuccess: (profile) => {
      if (buyer !== null) {
        queryClient.setQueryData(deliveryProfileQueryKey(buyer.id), profile);
      }
    },
  });
}
