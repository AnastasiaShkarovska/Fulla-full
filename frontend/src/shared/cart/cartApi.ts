import {
  useMutation,
  useQuery,
  useQueryClient,
  type QueryClient,
} from "@tanstack/react-query";
import { apiDelete, apiGet, apiPatch, apiPost } from "../../api/client";
import type { Cart, PublicVariants } from "../../api/types";
import { useCheckoutEnabled } from "../appConfig";

/**
 * The cart (ADR-0029), shared by the header counter, «В кошик» on the cards and /cart. Every
 * change answers with the whole cart, which replaces the cached one, so all of them agree.
 */
export const cartQueryKey = ["cart"] as const;

export const EMPTY_CART: Cart = {
  groups: [],
  totalUah: 0,
  itemCount: 0,
  readyForCheckout: false,
};

export function getCart(): Promise<Cart> {
  return apiGet<Cart>("/api/cart");
}

export function addCartItem(variantId: string, quantity = 1): Promise<Cart> {
  return apiPost<Cart>("/api/cart/items", { variantId, quantity });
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
    }: {
      variantId: string;
      quantity?: number;
    }) => addCartItem(variantId, quantity ?? 1),
    onSuccess: (cart) => storeCart(client, cart),
  });
}

export function useSetCartQuantity() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: ({
      variantId,
      quantity,
    }: {
      variantId: string;
      quantity: number;
    }) => setCartQuantity(variantId, quantity),
    onSuccess: (cart) => storeCart(client, cart),
    // A refused change (e.g. more than the stock): show the server's cart again.
    onError: () => client.invalidateQueries({ queryKey: cartQueryKey }),
  });
}

export function useRemoveCartItem() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (variantId: string) => removeCartItem(variantId),
    onSuccess: (cart) => storeCart(client, cart),
  });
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
