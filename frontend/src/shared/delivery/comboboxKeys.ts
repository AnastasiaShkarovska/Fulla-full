/**
 * The keyboard and the text of the Nova Poshta comboboxes (Combobox.tsx): «Місто» and
 * «Відділення / поштомат» on /checkout and in «Дані для доставки». Plain functions, so they are
 * tested without a DOM.
 */

export interface ComboboxOption {
  key: string;
  label: string;
  /** Grey under the name: the region of a city. */
  meta?: string;
}

export interface ComboboxState {
  open: boolean;
  /** The highlighted option; -1 = none. */
  active: number;
}

export interface ComboboxKeyResult {
  state: ComboboxState;
  /** The option to take, if the key chooses one. */
  pick?: number;
  /** Swallow the key (an arrow, Enter on an option, Esc on an open list). */
  preventDefault: boolean;
}

/**
 * ↓ / ↑ open the list or move through it (round), Enter takes the highlighted option, Esc
 * closes, Tab takes the highlighted option and lets the focus go on. Other keys change nothing.
 */
export function comboboxKey(
  state: ComboboxState,
  key: string,
  count: number,
): ComboboxKeyResult {
  const keep = { state, preventDefault: false };
  switch (key) {
    case "ArrowDown":
    case "ArrowUp": {
      if (!state.open) {
        return { state: { open: true, active: -1 }, preventDefault: true };
      }
      if (count === 0) return { state, preventDefault: true };
      const step = key === "ArrowDown" ? 1 : -1;
      const from =
        state.active === -1 ? (step === 1 ? -1 : count) : state.active;
      const active = (from + step + count) % count;
      return { state: { open: true, active }, preventDefault: true };
    }
    case "Enter":
      if (state.open && state.active >= 0 && state.active < count) {
        return {
          state: { open: false, active: -1 },
          pick: state.active,
          preventDefault: true,
        };
      }
      return keep;
    case "Escape":
      if (!state.open) return keep;
      return { state: { open: false, active: -1 }, preventDefault: true };
    case "Tab":
      if (state.open && state.active >= 0 && state.active < count) {
        return {
          state: { open: false, active: -1 },
          pick: state.active,
          preventDefault: false,
        };
      }
      return { state: { open: false, active: -1 }, preventDefault: false };
    default:
      return keep;
  }
}

/** The label split around the first match of `query` (any case), to show the match in bold. */
export function splitMatch(
  label: string,
  query: string,
): { before: string; match: string; after: string } {
  const q = query.trim();
  const at =
    q === ""
      ? -1
      : label.toLocaleLowerCase("uk").indexOf(q.toLocaleLowerCase("uk"));
  if (at === -1) return { before: label, match: "", after: "" };
  return {
    before: label.slice(0, at),
    match: label.slice(at, at + q.length),
    after: label.slice(at + q.length),
  };
}
