/**
 * What the buyer chose on an event's page, in its URL (so it can be shared and survives a
 * reload): ?what=dresses&palette=green&shade=olive&shade=mint. Pure functions.
 */
import type { EventFilter, EventGroupKey, EventSelection } from "./eventRules";
import {
  familyOf,
  isShade,
  type ShadeFamilyKey,
  type ShadeKey,
} from "./eventShades";

const GROUP_PARAM = "what";
const FAMILY_PARAM = "palette";
const SHADE_PARAM = "shade";

export interface FilterChoice {
  group: EventGroupKey | null;
  family: ShadeFamilyKey | null;
  /** Shades of the family; none = the whole family. */
  shades: readonly ShadeKey[];
}

/** The choice of the URL; what the event has no longer (or never had) is ignored. */
export function filterInUrl(
  params: URLSearchParams,
  all: EventSelection,
): FilterChoice & { filter: EventFilter } {
  const what = params.get(GROUP_PARAM);
  const group = all.groups.find((item) => item.key === what)?.key ?? null;
  const family = all.event.palette ? familyOf(params.get(FAMILY_PARAM)) : null;
  const own: readonly ShadeKey[] = family?.shades ?? [];
  const shades = params
    .getAll(SHADE_PARAM)
    .filter((key): key is ShadeKey => isShade(key) && own.includes(key));
  return {
    group,
    family: family?.key ?? null,
    shades,
    filter: {
      group,
      shades: family === null ? null : shades.length > 0 ? shades : own,
    },
  };
}

/**
 * A click on a shade of the open family: off when it is on, on when it is off. `shown` = the
 * family's shades that have things. All on again = no list; the last one off = no family.
 */
export function toggleShade(
  shade: ShadeKey,
  shown: readonly ShadeKey[],
  chosen: readonly ShadeKey[],
): Partial<FilterChoice> {
  const on = shown.filter((key) => chosen.length === 0 || chosen.includes(key));
  const next = on.includes(shade)
    ? on.filter((key) => key !== shade)
    : shown.filter((key) => key === shade || on.includes(key));
  if (next.length === 0) return { family: null, shades: [] };
  return { shades: next.length === shown.length ? [] : next };
}

export function withFilter(
  params: URLSearchParams,
  choice: Partial<FilterChoice>,
): URLSearchParams {
  const next = new URLSearchParams(params);
  if (choice.group !== undefined) {
    next.delete(GROUP_PARAM);
    if (choice.group !== null) next.set(GROUP_PARAM, choice.group);
  }
  if (choice.family !== undefined) {
    next.delete(FAMILY_PARAM);
    if (choice.family !== null) next.set(FAMILY_PARAM, choice.family);
  }
  if (choice.shades !== undefined) {
    next.delete(SHADE_PARAM);
    for (const shade of choice.shades) next.append(SHADE_PARAM, shade);
  }
  return next;
}
