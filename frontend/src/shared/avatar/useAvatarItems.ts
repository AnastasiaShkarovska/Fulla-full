import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { apiGet, apiPut } from "../../api/client";
import type { AvatarItems } from "../../api/types";
import { useBuyerSession } from "../buyerSession";
import { normalizeItems } from "./wardrobe";

/** Removed with the rest of the account's data by resetForNewSession (login, logout). */
export const avatarItemsQueryKey = ["buyer", "avatar"] as const;
const saveKey = ["buyer", "avatar", "save"] as const;

export function getAvatarItems(): Promise<AvatarItems> {
  return apiGet<AvatarItems>("/api/me/avatar");
}

export function putAvatarItems(itemIds: string[]): Promise<AvatarItems> {
  return apiPut<AvatarItems>("/api/me/avatar", { itemIds });
}

export interface AvatarItemsState {
  /** What the hedgehog wears now (normalized; empty for a guest and while loading). */
  items: string[];
  /** Puts the set on at once (optimistic) and saves it; on an error the old set comes back. */
  save: (items: string[]) => void;
  saveFailed: boolean;
}

/**
 * The worn items of the logged-in buyer (GET /api/me/avatar): one cache for the header, /account
 * and the wardrobe, so every avatar shows the same hedgehog. A guest never asks (no 401).
 */
export function useAvatarItems(): AvatarItemsState {
  const queryClient = useQueryClient();
  const { isLoggedIn } = useBuyerSession();
  const query = useQuery({
    queryKey: avatarItemsQueryKey,
    queryFn: getAvatarItems,
    enabled: isLoggedIn,
    retry: false,
  });
  const mutation = useMutation({
    mutationKey: saveKey,
    mutationFn: putAvatarItems,
    onMutate: async (itemIds) => {
      await queryClient.cancelQueries({ queryKey: avatarItemsQueryKey });
      const previous =
        queryClient.getQueryData<AvatarItems>(avatarItemsQueryKey);
      queryClient.setQueryData<AvatarItems>(avatarItemsQueryKey, { itemIds });
      return { previous };
    },
    onError: (_error, _itemIds, context) => {
      // Only when no newer save is on its way: that one decides what is worn.
      if (queryClient.isMutating({ mutationKey: saveKey }) <= 1) {
        queryClient.setQueryData(avatarItemsQueryKey, context?.previous);
      }
    },
    onSuccess: (saved) => {
      if (queryClient.isMutating({ mutationKey: saveKey }) <= 1) {
        queryClient.setQueryData(avatarItemsQueryKey, saved);
      }
    },
  });
  return {
    items: isLoggedIn ? normalizeItems(query.data?.itemIds ?? []) : [],
    save: (items) => mutation.mutate(normalizeItems(items)),
    saveFailed: mutation.isError,
  };
}
