# ADR-0021: «Повернути попередню» — undo of the last swipe decisions in the feed

## Status
Proposed — 2026-11-30. Brings back a part of US-12 («повертатися до попередньої картки», Out of Scope in the MVP story map; `CLAUDE.md` §1.2: «Like/skip is final on the device»). It also removes a product from the local «Вподобане» on undo, while ADR-0012 treats favourites as append-only. Needs the team lead's decision.

## Context
A swipe is quick and easy to make by accident. Without a way back, an accidental «Не сьогодні» hides a product forever (the viewed IDs are now kept in localStorage), and an accidental like adds it to «Вподобане». The feed state is in the browser only: progress and brand scores (`features/feed/session.ts`, `brandAffinity.ts`) and «Вподобане» (`shared/productLists.ts`). Nothing about it is on the server yet.

## Options
1. **Keep decisions final (status quo).**
   \+ Simplest; matches the MVP map.
   − Accidental swipes can't be fixed; the buyer must look for the product in the catalogue.
2. **A full history in localStorage (back through every viewed card).**
   \+ Works across reloads.
   − Grows without limit, conflicts with other tabs, and «Вподобане» would need tombstones once it syncs to the server (ADR-0012).
3. **Undo of the last few decisions, in page memory only (chosen).**
   \+ Covers the accidental swipe, the real need. No storage format, no server, nothing to merge.
   − Lost on reload or when the filters change.

## Decision
Option 3:
- **History** — at most `UNDO_LIMIT = 5` entries `{cardId, direction, addedToFavorites, progressBefore, scoresBefore}`, kept in React state of `FeedPage` (`features/feed/undo.ts`, pure functions). It is cleared on unmount and when the queue's filters change. A like refused by the «Вподобане» limit is not an entry.
- **Undo** puts the state back as it was before that decision:
  - the progress (the card is unviewed again, also in `fulla.feedSession.v1` via `forgetViewed`);
  - the brand scores (the snapshot, not a subtraction);
  - «Вподобане» — the product is removed only if that very swipe added it. A product that was already there stays, and one the buyer already removed is fine.
  - The cart is never touched.
- **Deck** — the returned card is on top, the previous top card right under it, the rest of the queue in the same order. The card flies in from the side it was swiped to; with `prefers-reduced-motion`, without the flight. The flip resets.
- **Controls** — a small round button between «Не сьогодні» and «Сподобалось» (on desktop, under «Не сьогодні»), with a tooltip and aria-label «Повернути попередню». Backspace and Ctrl/Cmd+Z do the same, except in fields and on «На сайт бренду». The button also shows on «Ви переглянули всі…», so the last card can come back. It is unavailable (`aria-disabled`, so the focus stays on it) with no history, while a card flies off or comes back, and while the filter panel or the help is open. «Картку повернуто» is announced in an aria-live region.

## Consequences
- **Simpler:** an accidental swipe is undone in one tap; all rules are pure functions with tests.
- **Harder:** «Вподобане» can now shrink from the feed, not only by its own remove action. When favourites sync to the server (ADR-0012), an undo of a like must reach it too, or the union would bring the product back.
- **Postponed:** undo across reloads or filter changes, a longer history, redo.

## Related stories
US-12 (part revived: undo of the last decisions only), US-09, US-10, US-16. ADR-0008, ADR-0012, ADR-0020 (brand scores are in `brandAffinity.ts`).
