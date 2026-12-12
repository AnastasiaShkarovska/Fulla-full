import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
  ApiError,
  postCheckoutPromo,
  postCheckoutQuote,
} from "../../api/client";
import type { Cart, ErrorCode, Quote } from "../../api/types";

/**
 * «Знижки й акції»: the server's price of the cart (POST /api/checkout/quote). The key carries
 * the cart's sum and count, so a changed cart asks again.
 */
export const quoteQueryKey = (
  cart: Pick<Cart, "totalUah" | "itemCount"> | undefined,
  promoCode: string | null,
  useBonuses: boolean,
) =>
  [
    "checkout",
    "quote",
    cart?.totalUah ?? null,
    cart?.itemCount ?? null,
    promoCode,
    useBonuses,
  ] as const;

export const PROMO_ERRORS: readonly ErrorCode[] = [
  "PROMO_NOT_FOUND",
  "PROMO_EXPIRED",
  "PROMO_MIN_ORDER",
  "PROMO_ALREADY_USED",
];

/** The quote of the cart with no promo and no bonuses (the cart page: «Щасливий свайп»). */
export function useCartQuote(cart: Cart | undefined) {
  return useQuery({
    queryKey: quoteQueryKey(cart, null, false),
    queryFn: () => postCheckoutQuote({ promoCode: null, useBonuses: false }),
    enabled: cart !== undefined && cart.itemCount > 0,
    staleTime: 30_000,
    retry: false,
  });
}

/**
 * The checkout's quote: the applied promo code and «Списати бонуси». `apply(code)` checks a
 * code (POST /api/checkout/promo); a refused code keeps the previous quote and gives its error.
 */
export function useCheckoutQuote(cart: Cart) {
  const client = useQueryClient();
  const [promoCode, setPromoCode] = useState<string | null>(null);
  const [useBonuses, setUseBonuses] = useState(false);
  const [promoError, setPromoError] = useState<ErrorCode | null>(null);
  const [applying, setApplying] = useState(false);
  const quote = useQuery({
    queryKey: quoteQueryKey(cart, promoCode, useBonuses),
    queryFn: () => postCheckoutQuote({ promoCode, useBonuses }),
    staleTime: 30_000,
    retry: false,
    placeholderData: (previous) => previous,
  });

  async function apply(code: string) {
    const trimmed = code.trim();
    if (trimmed === "") return;
    setApplying(true);
    setPromoError(null);
    try {
      const result: Quote = await postCheckoutPromo({
        code: trimmed,
        useBonuses,
      });
      const applied = result.promoCode ?? trimmed.toUpperCase();
      client.setQueryData(quoteQueryKey(cart, applied, useBonuses), result);
      setPromoCode(applied);
    } catch (error) {
      setPromoError(
        error instanceof ApiError ? error.code : "SERVICE_UNAVAILABLE",
      );
    } finally {
      setApplying(false);
    }
  }

  return {
    quote: quote.data,
    quoteFailed: quote.isError,
    promoCode,
    useBonuses,
    setUseBonuses,
    promoError,
    applying,
    apply: (code: string) => void apply(code),
    /** «×» on the chip, or a code the order refused. */
    removePromo(error: ErrorCode | null = null) {
      setPromoCode(null);
      setPromoError(error);
    },
  };
}
