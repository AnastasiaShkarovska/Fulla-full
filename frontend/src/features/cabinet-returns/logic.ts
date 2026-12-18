import type {
  ReturnAddress,
  ReturnSummary,
  ReturnSummaryLine,
} from "../../api/types";

/** The brand's buttons of one request, by its state (ADR-0034); the server checks each again. */
export type BrandReturnButton =
  | "approve"
  | "reject"
  | "receiveRefund"
  | "receive"
  | "markRefunded"
  | "shipExchange"
  | "retry";

export function brandButtons(
  request: Pick<ReturnSummary, "status" | "type" | "paymentMethod">,
): BrandReturnButton[] {
  const cardReturn =
    request.type === "RETURN" && request.paymentMethod === "CARD";
  switch (request.status) {
    case "REQUESTED":
      return ["approve", "reject"];
    case "SHIPPED_BACK":
      // A card return is refunded through LiqPay by the same click.
      return [cardReturn ? "receiveRefund" : "receive"];
    case "RECEIVED":
      if (request.type === "EXCHANGE") return ["shipExchange"];
      return request.paymentMethod === "COD" ? ["markRefunded"] : [];
    case "REFUND_FAILED":
      return ["retry"];
    default:
      return [];
  }
}

/** New requests waiting for the brand: the badge of «Повернення». */
export function newRequestsCount(requests: readonly ReturnSummary[]): number {
  return requests.filter((r) => r.status === "REQUESTED").length;
}

/** «Сукня · S → M × 1»: size and colour, and the new ones of an exchange. */
export function lineLabel(line: ReturnSummaryLine): string {
  const was = [line.size, line.color].filter(Boolean).join(" · ");
  const now = [line.exchangeSize, line.exchangeColor]
    .filter(Boolean)
    .join(" · ");
  return `${line.productName} · ${was}${now === "" ? "" : ` → ${now}`} × ${line.quantity}`;
}

export interface AddressInputs {
  recipient: string;
  phone: string;
  city: string;
  warehouse: string;
}

export const emptyAddress: AddressInputs = {
  recipient: "",
  phone: "",
  city: "",
  warehouse: "",
};

/**
 * The address of the settings form: all four fields → the address, all empty → none (removed),
 * some → "incomplete" (the form says so; the server would answer RETURN_INVALID).
 */
export function addressOf(
  inputs: AddressInputs,
): ReturnAddress | null | "incomplete" {
  const clean = {
    recipient: inputs.recipient.trim(),
    phone: inputs.phone.trim(),
    city: inputs.city.trim(),
    warehouse: inputs.warehouse.trim(),
  };
  const filled = Object.values(clean).filter((v) => v !== "").length;
  if (filled === 0) return null;
  if (filled < 4) return "incomplete";
  return clean;
}
