import { useQuery } from "@tanstack/react-query";
import { useBuyerSession } from "../buyerSession";
import { getMyQuestionsUnread, myQuestionsUnreadKey } from "./questionsApi";

/**
 * The badge of «Мої питання» (ADR-0035): the buyer's threads with a brand answer not opened yet;
 * 0 for a guest. Refreshed every minute and when the window gets the focus.
 */
export function useMyQuestionsUnread(): number {
  const session = useBuyerSession();
  const unread = useQuery({
    queryKey: myQuestionsUnreadKey,
    queryFn: getMyQuestionsUnread,
    enabled: session.isLoggedIn,
    refetchInterval: 60_000,
  });
  return session.isLoggedIn ? (unread.data?.count ?? 0) : 0;
}
