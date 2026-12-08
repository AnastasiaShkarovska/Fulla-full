import {
  confirmErrors,
  contactErrors,
  deliveryErrors,
  stepOf,
  type CheckoutValues,
  type FieldErrors,
} from "./checkoutForm";

/**
 * Which steps of /checkout are open: any number at once, each opened and closed by its header.
 * «Далі» closes its step and opens the next one. `seen` = the steps the buyer has opened (the
 * payment has a default, so it counts as filled only once looked at).
 */
export interface StepsState {
  open: ReadonlySet<number>;
  seen: ReadonlySet<number>;
}

export const STEP_COUNT = 4;

/** The first step that still needs the buyer: contacts, then delivery, else the payment. */
export function firstOpenStep(values: CheckoutValues): number {
  if (Object.keys(contactErrors(values)).length > 0) return 0;
  if (Object.keys(deliveryErrors(values)).length > 0) return 1;
  return 2;
}

export function initialSteps(values: CheckoutValues): StepsState {
  const first = firstOpenStep(values);
  return { open: new Set([first]), seen: new Set([first]) };
}

/** A click on a step's header. */
export function toggleStep(state: StepsState, index: number): StepsState {
  const open = new Set(state.open);
  if (open.has(index)) open.delete(index);
  else open.add(index);
  return { open, seen: new Set([...state.seen, index]) };
}

/** «Далі» on a valid step: it closes, the next one opens. */
export function advanceStep(state: StepsState, index: number): StepsState {
  const open = new Set(state.open);
  open.delete(index);
  const next = Math.min(index + 1, STEP_COUNT - 1);
  open.add(next);
  return { open, seen: new Set([...state.seen, index, next]) };
}

/** Errors found on submit: every step with one opens (the others stay as they are). */
export function openStepsWithErrors(
  state: StepsState,
  errors: FieldErrors,
): StepsState {
  const withErrors = Object.keys(errors).map(stepOf);
  return {
    open: new Set([...state.open, ...withErrors]),
    seen: new Set([...state.seen, ...withErrors]),
  };
}

/** Everything the final button checks, in step order: a closed step may still be empty. */
export function allErrors(values: CheckoutValues): FieldErrors {
  return {
    ...contactErrors(values),
    ...deliveryErrors(values),
    ...confirmErrors(values),
  };
}

/** Is the step filled in (✓ and the summary when closed)? The last one never is. */
export function stepDone(
  index: number,
  values: CheckoutValues,
  state: StepsState,
): boolean {
  if (index === 0) return Object.keys(contactErrors(values)).length === 0;
  if (index === 1) return Object.keys(deliveryErrors(values)).length === 0;
  if (index === 2) return state.seen.has(2) && !state.open.has(2);
  return false;
}
