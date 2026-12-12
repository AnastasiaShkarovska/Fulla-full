/**
 * «⊞ Каталог» in the side menu opens the big catalogue menu of the header (CategoryMenu): one
 * cancelable window event; the mounted CategoryMenu takes it (preventDefault) and opens. When no
 * CategoryMenu is there to take it, the caller goes to /categories instead.
 */
export const OPEN_CATALOG_EVENT = "fulla:open-catalog-menu";

/** Asks the header to open «Каталог»; true when a CategoryMenu opened it. */
export function requestCatalogMenu(
  target: EventTarget | undefined = typeof window === "undefined"
    ? undefined
    : window,
): boolean {
  if (target === undefined) return false;
  const event = new Event(OPEN_CATALOG_EVENT, { cancelable: true });
  return !target.dispatchEvent(event);
}
