import { useCallback, useSyncExternalStore } from "react";
import {
  useMutation,
  useQuery,
  useQueryClient,
  type QueryClient,
} from "@tanstack/react-query";
import { apiDelete, apiGet, apiPatch, apiPost } from "../../api/client";
import type { Cart, MeasurementValues, PublicVariants } from "../../api/types";
import { useCheckoutEnabled } from "../appConfig";
import { cartQueryKey, createCartSync, type CartSync } from "./cartSync";

export { cartQueryKey } from "./cartSync";

/**
 * The cart (ADR-0029), shared by the header counter, «В кошик» on the cards and /cart. Every
 * change answers with the whole cart, which replaces the cached one, so all of them agree.
 * Quantity changes and removals are optimistic (cartSync.ts): the cache changes at once.
 */

export const EMPTY_CART: Cart = {
  groups: [],
  totalUah: 0,
  itemCount: 0,
  readyForCheckout: false,
};

export function getCart(): Promise<Cart> {
  return apiGet<Cart>("/api/cart");
}

/** «Під мірки» (api.md §2.8): the line's measurements and the comment for the brand. */
export interface MeasuredInput {
  measurements: MeasurementValues;
  measurementComment?: string;
}

export function addCartItem(
  variantId: string,
  quantity = 1,
  measured?: MeasuredInput,
): Promise<Cart> {
  return apiPost<Cart>("/api/cart/items", {
    variantId,
    quantity,
    ...measured,
  });
}

/** «Змінити» of a line «під мірки»: new measurements, the same quantity. */
export function setCartMeasurements(
  variantId: string,
  quantity: number,
  measured: MeasuredInput,
): Promise<Cart> {
  return apiPatch<Cart>(`/api/cart/items/${encodeURIComponent(variantId)}`, {
    quantity,
    ...measured,
  });
}

export function setCartQuantity(
  variantId: string,
  quantity: number,
): Promise<Cart> {
  return apiPatch<Cart>(`/api/cart/items/${encodeURIComponent(variantId)}`, {
    quantity,
  });
}

export function removeCartItem(variantId: string): Promise<Cart> {
  return apiDelete<Cart>(`/api/cart/items/${encodeURIComponent(variantId)}`);
}

export function getProductVariants(productId: string): Promise<PublicVariants> {
  return apiGet<PublicVariants>(
    `/api/products/${encodeURIComponent(productId)}/variants`,
  );
}

/** The cart of this browser or buyer; never asked while checkout is off. */
export function useCart() {
  const enabled = useCheckoutEnabled();
  return useQuery({
    queryKey: cartQueryKey,
    queryFn: getCart,
    enabled,
    retry: false,
  });
}

/** Number of items for the header badge (0 while off or loading). */
export function useCartCount(): number {
  return useCart().data?.itemCount ?? 0;
}

function storeCart(client: QueryClient, cart: Cart) {
  client.setQueryData(cartQueryKey, cart);
}

export function useAddToCart() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: ({
      variantId,
      quantity,
      measured,
    }: {
      variantId: string;
      quantity?: number;
      measured?: MeasuredInput;
    }) => addCartItem(variantId, quantity ?? 1, measured),
    onSuccess: (cart) => storeCart(client, cart),
  });
}

export function useSetCartMeasurements() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: ({
      variantId,
      quantity,
      measured,
    }: {
      variantId: string;
      quantity: number;
      measured: MeasuredInput;
    }) => setCartMeasurements(variantId, quantity, measured),
    onSuccess: (cart) => storeCart(client, cart),
  });
}

/** One CartSync per QueryClient: every cart view and the header see the same changes. */
const syncs = new WeakMap<QueryClient, CartSync>();

export function cartSyncFor(client: QueryClient): CartSync {
  let sync = syncs.get(client);
  if (sync === undefined) {
    sync = createCartSync(client, {
      setQuantity: setCartQuantity,
      remove: removeCartItem,
    });
    syncs.set(client, sync);
  }
  return sync;
}

/**
 * «−» / «+»: the new quantity shows at once (with every sum); the request goes ~300 ms after
 * the last click of the line, one at a time. Never blocks the buttons.
 */
export function useSetCartQuantity(): (
  variantId: string,
  quantity: number,
) => void {
  const sync = cartSyncFor(useQueryClient());
  return useCallback(
    (variantId, quantity) => sync.setQuantity(variantId, quantity),
    [sync],
  );
}

/** Removes a line at once (optimistic); it comes back with its error if the server refuses. */
export function useRemoveCartItem(): (variantId: string) => void {
  const sync = cartSyncFor(useQueryClient());
  return useCallback((variantId) => sync.remove(variantId), [sync]);
}

/** The last refused change of a line (shown under it), until its next change. */
export function useCartLineError(variantId: string): unknown {
  const sync = cartSyncFor(useQueryClient());
  return useSyncExternalStore(
    sync.subscribe,
    () => sync.errorOf(variantId),
    () => undefined,
  );
}

/** Sizes of a card for «В кошик»; not asked while checkout is off. */
export function useProductVariants(productId: string) {
  const enabled = useCheckoutEnabled();
  return useQuery({
    queryKey: ["variants", productId],
    queryFn: () => getProductVariants(productId),
    enabled,
    retry: false,
    staleTime: 30_000,
  });
}
