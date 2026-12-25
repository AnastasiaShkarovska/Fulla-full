import { apiPost } from "../../api/client";
import type { AdvertiseRequest } from "../../api/types";
import type { AdvertiseRequestForm } from "../../shared/validation";

/** The form as the API takes it: an empty phone is left out. */
export function advertiseRequestBody(
  form: AdvertiseRequestForm,
): AdvertiseRequest {
  const { phone, ...rest } = form;
  return phone === "" ? rest : { ...rest, phone };
}

/** POST /api/advertise-requests (api.md §2.10): 204, or 400 with `fields`, or 429. */
export function sendAdvertiseRequest(
  form: AdvertiseRequestForm,
): Promise<void> {
  return apiPost<void>("/api/advertise-requests", advertiseRequestBody(form));
}
