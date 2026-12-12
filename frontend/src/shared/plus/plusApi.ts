import {
  useMutation,
  useQuery,
  useQueryClient,
  type QueryClient,
} from "@tanstack/react-query";
import {
  apiDelete,
  apiGet,
  apiPost,
  apiPostForBlob,
  apiUpload,
} from "../../api/client";
import type {
  SubscriptionStatus,
  TryOnPhotoResponse,
  TryOnRequest,
} from "../../api/types";
import { buyerMeQueryKey, useBuyerSession } from "../buyerSession";

/** FULLA+ (ADR-0030): GET / POST / DELETE /api/me/subscription and the private try-on photo. */
export const subscriptionQueryKey = ["me", "subscription"] as const;

/** The same limits as the server: 5 MB, PNG / JPEG / WEBP (checked again there by magic bytes). */
export const TRY_ON_PHOTO_MAX_BYTES = 5_242_880;
export const TRY_ON_PHOTO_TYPES = [
  "image/png",
  "image/jpeg",
  "image/webp",
] as const;

export interface PlusState {
  /** Still asking who is logged in or what the subscription is. */
  isPending: boolean;
  isLoggedIn: boolean;
  /** null for a guest, a brand and while loading. */
  status: SubscriptionStatus | null;
}

/**
 * FULLA+ of this browser's buyer. Asked only when a buyer is logged in (a guest never gets a
 * 401); a logout forgets it with every other buyer query (resetForNewSession).
 */
export function usePlus(): PlusState {
  const session = useBuyerSession();
  const query = useQuery({
    queryKey: subscriptionQueryKey,
    queryFn: () => apiGet<SubscriptionStatus>("/api/me/subscription"),
    enabled: session.isLoggedIn,
    retry: false,
  });
  return {
    isPending: session.isPending || (session.isLoggedIn && query.isPending),
    isLoggedIn: session.isLoggedIn,
    status: session.isLoggedIn ? (query.data ?? null) : null,
  };
}

function setStatus(queryClient: QueryClient, status: SubscriptionStatus) {
  queryClient.setQueryData(subscriptionQueryKey, status);
  // The «Вподобане» limit follows FULLA+ (ADR-0012: 220 with it, 120 without): read it again.
  void queryClient.invalidateQueries({ queryKey: buyerMeQueryKey });
}

function patchStatus(
  queryClient: QueryClient,
  patch: Partial<SubscriptionStatus>,
) {
  queryClient.setQueryData<SubscriptionStatus>(subscriptionQueryKey, (old) =>
    old === undefined ? old : { ...old, ...patch },
  );
}

/** «Підписатись»: the demo subscription starts at once (no payment yet). */
export function useSubscribe() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: () => apiPost<SubscriptionStatus>("/api/me/subscription"),
    onSuccess: (status) => setStatus(queryClient, status),
  });
}

/** «Скасувати підписку». */
export function useCancelSubscription() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: () => apiDelete<SubscriptionStatus>("/api/me/subscription"),
    onSuccess: (status) => setStatus(queryClient, status),
  });
}

/** What is wrong with a chosen file before it is sent; null = fine. */
export function photoFileProblem(file: {
  size: number;
  type: string;
}): "tooBig" | "wrongType" | null {
  if (!(TRY_ON_PHOTO_TYPES as readonly string[]).includes(file.type)) {
    return "wrongType";
  }
  if (file.size === 0 || file.size > TRY_ON_PHOTO_MAX_BYTES) return "tooBig";
  return null;
}

/**
 * A photo over the limit is made smaller in the browser before it is sent: the long side at
 * most 2000px, then JPEG at falling quality (and, if still too big, a smaller size) until it
 * fits TRY_ON_PHOTO_MAX_BYTES. Null when the browser cannot read the image.
 */
export async function shrinkPhoto(file: File): Promise<File | null> {
  let bitmap: ImageBitmap;
  try {
    bitmap = await createImageBitmap(file);
  } catch {
    return null;
  }
  try {
    for (const side of [2000, 1600, 1200]) {
      const scale = Math.min(1, side / Math.max(bitmap.width, bitmap.height));
      const canvas = document.createElement("canvas");
      canvas.width = Math.round(bitmap.width * scale);
      canvas.height = Math.round(bitmap.height * scale);
      const context = canvas.getContext("2d");
      if (context === null) return null;
      context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
      for (const quality of [0.88, 0.8, 0.7]) {
        const blob = await new Promise<Blob | null>((resolve) =>
          canvas.toBlob(resolve, "image/jpeg", quality),
        );
        if (
          blob !== null &&
          blob.size > 0 &&
          blob.size <= TRY_ON_PHOTO_MAX_BYTES
        ) {
          const name = file.name.replace(/\.[^.]+$/, "") + ".jpg";
          return new File([blob], name, { type: "image/jpeg" });
        }
      }
    }
    return null;
  } finally {
    bitmap.close();
  }
}

/** The form of POST /api/me/try-on-photo: the file and the consent, always together. */
export function photoForm(file: Blob, consent: boolean): FormData {
  const form = new FormData();
  form.append("file", file);
  form.append("consent", consent ? "true" : "false");
  return form;
}

/** Uploads (or replaces) the photo; the consent is part of the request. */
export function useUploadTryOnPhoto() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ file, consent }: { file: File; consent: boolean }) =>
      apiUpload<TryOnPhotoResponse>(
        "/api/me/try-on-photo",
        photoForm(file, consent),
      ),
    onSuccess: (photo) =>
      patchStatus(queryClient, { tryOnPhotoUploadedAt: photo.uploadedAt }),
  });
}

/** «Видалити фото»: removed on the server for real. */
export function useDeleteTryOnPhoto() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: () => apiDelete<undefined>("/api/me/try-on-photo"),
    onSuccess: () => patchStatus(queryClient, { tryOnPhotoUploadedAt: null }),
  });
}

/**
 * The address of the owner's photo. Served only with the buyer's session cookie, never
 * cached; `v` makes the <img> load a replaced photo at once.
 */
export function tryOnPhotoUrl(uploadedAt: string): string {
  return `/api/me/try-on-photo?v=${encodeURIComponent(uploadedAt)}`;
}

/** Joins the ids of an outfit's things worn before the last one into one «base» («a,b»). */
export const OUTFIT_SEPARATOR = ",";

/** POST /api/try-on: the picture of the buyer wearing the product. */
export function requestTryOn(
  productId: string,
  signal?: AbortSignal,
  baseProductId?: string,
): Promise<{ blob: Blob; mode: string | null }> {
  // «a,b» = an outfit (OUTFIT_SEPARATOR): the things worn before this one, in order.
  const chain = baseProductId?.split(OUTFIT_SEPARATOR) ?? [];
  const body: TryOnRequest =
    chain.length >= 2
      ? { productId, baseProductIds: chain }
      : baseProductId === undefined || baseProductId === productId
        ? { productId }
        : { productId, baseProductId };
  return apiPostForBlob("/api/try-on", body, signal);
}

/**
 * What «Приміряти» on the open card does for this buyer:
 * - hidden while it is not known yet, and with FULLA+ but no photo;
 * - «plus»: a guest or no FULLA+ → /plus;
 * - «open»: FULLA+ and a photo → the «Примірка» window.
 */
export type TryOnAction = "hidden" | "plus" | "open";

export function tryOnAction(
  state: Pick<PlusState, "isPending" | "isLoggedIn" | "status">,
): TryOnAction {
  if (state.isPending) return "hidden";
  if (!state.isLoggedIn || state.status === null || !state.status.active) {
    return "plus";
  }
  return state.status.tryOnPhotoUploadedAt === null ? "hidden" : "open";
}
