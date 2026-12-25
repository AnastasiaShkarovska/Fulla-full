/**
 * The tabs of the buyer's cabinet (/account?tab=…). «Огляд» is no ?tab. Here, not in
 * features/account: the order, return and question pages lead back to their tabs.
 */
export const ACCOUNT_TABS = [
  "overview",
  "orders",
  "returns",
  "questions",
  "details",
] as const;
export type AccountTab = (typeof ACCOUNT_TABS)[number];

/** The card of «Дані» open for editing (?tab=details&edit=…): «+ Додати» leads straight to it. */
export type AccountEdit = "personal" | "delivery";

const TAB_PARAM = "tab";
const EDIT_PARAM = "edit";

/** The tab of the URL; an unknown one is «Огляд». */
export function accountTabOf(params: URLSearchParams): AccountTab {
  const value = params.get(TAB_PARAM);
  return ACCOUNT_TABS.find((tab) => tab === value) ?? "overview";
}

export function accountEditOf(params: URLSearchParams): AccountEdit | null {
  const value = params.get(EDIT_PARAM);
  return value === "personal" || value === "delivery" ? value : null;
}

/** The address of a tab, with a card of «Дані» open for editing when given. */
export function accountPath(tab: AccountTab, edit?: AccountEdit): string {
  const params = new URLSearchParams();
  if (tab !== "overview") params.set(TAB_PARAM, tab);
  if (edit !== undefined) params.set(EDIT_PARAM, edit);
  const query = params.toString();
  return query === "" ? "/account" : `/account?${query}`;
}

/** The tab an arrow key, Home or End moves to; null for any other key. */
export function accountTabAfterKey(
  key: string,
  current: AccountTab,
): AccountTab | null {
  const count = ACCOUNT_TABS.length;
  const index = ACCOUNT_TABS.indexOf(current);
  switch (key) {
    case "ArrowRight":
      return ACCOUNT_TABS[(index + 1) % count] ?? null;
    case "ArrowLeft":
      return ACCOUNT_TABS[(index - 1 + count) % count] ?? null;
    case "Home":
      return ACCOUNT_TABS[0];
    case "End":
      return ACCOUNT_TABS[count - 1] ?? null;
    default:
      return null;
  }
}
