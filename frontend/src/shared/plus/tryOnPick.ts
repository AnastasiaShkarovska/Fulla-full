import { createContext } from "react";
import type { FeedCard } from "../../api/types";

/**
 * Set around the open card shown OVER «Примірка»: its own «Приміряти» gives the thing to that
 * window instead of opening a second one. null = the card is anywhere else.
 */
export const TryOnPickContext = createContext<
  ((card: FeedCard) => void) | null
>(null);
