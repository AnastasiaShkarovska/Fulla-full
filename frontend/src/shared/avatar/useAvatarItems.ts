import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useRef, useState } from "react";
import { apiGet, apiPut } from "../../api/client";
import type { AvatarItems } from "../../api/types";
import { useBuyerSession } from "../buyerSession";
import {
  createAvatarSaver,
  staleBackendHint,
  type AvatarSaver,
} from "./avatarSaver";
import { normalizeItems } from "./wardrobe";

/** Removed with the rest of the account's data by resetForNewSession (login, logout). */
export const avatarItemsQueryKey = ["buyer", "avatar"] as const;
/** The last set the server confirmed (GET or PUT): shown again when a save fails. */
const confirmedQueryKey = ["buyer", "avatar", "confirmed"] as const;

export function getAvatarItems(): Promise<AvatarItems> {
  return apiGet<AvatarItems>("/api/me/avatar");
}

export function putAvatarItems(itemIds: string[]): Promise<AvatarItems> {
  return apiPut<AvatarItems>("/api/me/avatar", { itemIds });
}

/** PUT /api/me/avatar/name: null removes the name; answers with the items and the name. */
export function putHedgehogName(
  hedgehogName: string | null,
): Promise<AvatarItems> {
  return apiPut<AvatarItems>("/api/me/avatar/name", { hedgehogName });
}

export interface AvatarItemsState {
  /** What the hedgehog wears now (normalized; empty for a guest and while loading). */
  items: string[];
  /**
   * Changes the set from the newest one in the cache (not from an older render, so two fast
   * clicks both count), shows it at once and saves it in the background.
   */
  update: (change: (current: string[]) => string[]) => void;
  /** The last save failed: the page says so; the set shown is re-read from the server. */
  saveFailed: boolean;
  /** The hedgehog's name; null = none (and for a guest). */
  hedgehogName: string | null;
  /** Saves the name (null removes it); rejects when the server refuses or cannot be reached. */
  rename: (hedgehogName: string | null) => Promise<void>;
}

/**
 * The worn items of the logged-in buyer (GET /api/me/avatar): one cache for the header, /account
 * and the wardrobe, so every avatar shows the same hedgehog. Only this page writes it, so the
 * cache is never refetched on its own (no older answer over a newer choice). A guest never asks.
 */
export function useAvatarItems(): AvatarItemsState {
  const queryClient = useQueryClient();
  const { isLoggedIn } = useBuyerSession();
  const [saveFailed, setSaveFailed] = useState(false);
  const query = useQuery({
    queryKey: avatarItemsQueryKey,
    queryFn: async () => {
      const saved = await getAvatarItems();
      queryClient.setQueryData(confirmedQueryKey, saved);
      return saved;
    },
    enabled: isLoggedIn,
    retry: false,
    staleTime: Infinity,
  });

  const saver = useRef<AvatarSaver | null>(null);
  saver.current ??= createAvatarSaver({
    put: putAvatarItems,
    onSaved: (itemIds) => {
      queryClient.setQueryData<AvatarItems>(confirmedQueryKey, (old) => ({
        ...old,
        itemIds,
      }));
      queryClient.setQueryData<AvatarItems>(avatarItemsQueryKey, (old) => ({
        ...old,
        itemIds,
      }));
    },
    onFailed: (error) => {
      if (import.meta.env.DEV) {
        const hint = staleBackendHint(error);
        if (hint !== null) console.error(hint);
      }
      // Not a silent step back: the page says the save failed, shows the last set the server
      // confirmed and asks the server again.
      setSaveFailed(true);
      queryClient.setQueryData<AvatarItems>(avatarItemsQueryKey, (old) => ({
        ...old,
        itemIds:
          queryClient.getQueryData<AvatarItems>(confirmedQueryKey)?.itemIds ??
          [],
      }));
      void queryClient.invalidateQueries({
        queryKey: avatarItemsQueryKey,
        exact: true,
      });
    },
  });

  return {
    items: isLoggedIn ? normalizeItems(query.data?.itemIds ?? []) : [],
    update: (change) => {
      const current = normalizeItems(
        queryClient.getQueryData<AvatarItems>(avatarItemsQueryKey)?.itemIds ??
          [],
      );
      const next = normalizeItems(change(current));
      setSaveFailed(false);
      // A GET still on its way must not land over the new set.
      void queryClient.cancelQueries({ queryKey: avatarItemsQueryKey });
      queryClient.setQueryData<AvatarItems>(avatarItemsQueryKey, (old) => ({
        ...old,
        itemIds: next,
      }));
      saver.current?.save(next);
    },
    saveFailed,
    hedgehogName: isLoggedIn ? (query.data?.hedgehogName ?? null) : null,
    rename: async (hedgehogName) => {
      const saved = await putHedgehogName(hedgehogName);
      // Only the name: the items keep what this page shows (a save of them may be on its way).
      for (const key of [avatarItemsQueryKey, confirmedQueryKey]) {
        queryClient.setQueryData<AvatarItems>(key, (old) => ({
          itemIds: old?.itemIds ?? saved.itemIds,
          hedgehogName: saved.hedgehogName ?? null,
        }));
      }
    },
  };
}
