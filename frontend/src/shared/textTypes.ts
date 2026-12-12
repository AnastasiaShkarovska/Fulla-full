/**
 * The type of a translation of a Ukrainian texts object (shared/messages.uk.ts): the same keys,
 * the same function parameters, the same tuple lengths, but any string instead of the
 * Ukrainian literal (the objects there are `as const`). shared/messages.en.ts declares every
 * object with it, so TypeScript reports a missing key or a function with other arguments.
 */
export type Widen<T> = T extends string
  ? string
  : T extends (...args: infer A) => infer R
    ? (...args: A) => Widen<R>
    : T extends readonly unknown[]
      ? { readonly [K in keyof T]: Widen<T[K]> }
      : T extends object
        ? { readonly [K in keyof T]: Widen<T[K]> }
        : T;
