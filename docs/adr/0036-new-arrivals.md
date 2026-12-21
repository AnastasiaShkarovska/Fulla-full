# ADR-0036: «Новинки» — one rule: first published within the last 14 days

## Status
Proposed — 2026-12-18. Product request of the team. Replaces the swipe feed's own «Новинка» rule of [ADR-0031](0031-swipe-feed-ranking.md) п. 5 (7 days from `published_at`, counted from the catalogue's median publishing time). Uses the search of [ADR-0025](0025-product-search.md).

## Context
«Новинки» meant three different things:
- the menus and the header led to `?sort=newest`: the whole catalogue ordered by `published_at`, with no date limit;
- the swipe feed's «Новинка» hint and boost used 7 days from `published_at`, but only for cards a day newer than the median of the catalogue;
- `published_at` is reset to `now()` on every republish (Draft → Published), and an imported card that comes back to its site keeps it only while it stays Published, so old things became «new» again.

A buyer saw different «new» things in the menu, the feed and the catalogue, and a brand could make an old card «new» by unpublishing and publishing it.

## Options
1. **Keep `published_at`, only cap `?sort=newest` at N days.** \+ No migration. − A republish still makes an old card new; the feed keeps its own rule.
2. **Count from `created_at`.** \+ Exists. − A draft that waited a month before publishing is never «new» on FULLA; an imported card's row may be older than its first publication.
3. **A new column `first_published_at`, set by the first publication only; one rule on the server (chosen).** \+ One meaning everywhere; republish and re-import can't game it. − A migration and a backfill; every publishing statement must keep the column.

## Decision
- **Column.** `products.first_published_at timestamptz NULL` (migration `V20270108_1200__first_published_at.sql`). Set to `now()` by the **first** publication only: `COALESCE(first_published_at, now())` in `ProductRepository.publish`, `publishMany` and the import upsert (`upsertImported`, insert and conflict branches). **Never reset**: not by Draft (every unpublish leaves it), not by a republish, not by a re-import, not by the operator. `published_at` stays the feed position (a republish still moves the card to the end of the feed, INV of ADR-0009).
- **Backfill.** Existing cards: `first_published_at = published_at` for Published cards; imported Drafts (`source_id` set) get `created_at` (they were published when imported, so a returning one is not new). Brand Drafts never published stay `NULL`.
- **The rule, in one place.** `ua.fulla.common.NewArrivals`: `NEW_ARRIVAL_DAYS = 14`. A card is new while `now < first_published_at + 14 days` (exactly 14 days later it is not). The frontend has no day count of its own: every card carries the server's result.
- **API.**
  - `FeedCard` (feed, search, products-by-ids) and the brand card add `firstPublishedAt?` (left out for a card never published), `isNew: boolean` (always) and `newUntil?` (= `firstPublishedAt` + 14 days).
  - `GET /api/config` adds `newArrivalDays: 14`.
  - `GET /api/search` adds `new=true` (or `1`): only cards first published within the window, ordered by `first_published_at DESC, id` unless another `sort` is chosen; `q` is optional with it. The window is 14 days, or **30 days while fewer than 12 cards** pass the other filters in 14 (`NewArrivals.windowDays`). The response adds `newWindowDays` (14 or 30), left out without `new=true`.
  - `?sort=newest` stays a plain order by `published_at` (catalogue and search). It is no longer called «Новинки».
- **Frontend.**
  - The menus (desktop, the phone's accordion, the header's «Каталог») link «Новинки» to `/categories?new=true` (with a section or category: `…&gender=women&new=true`). «Свайпати новинки» links to `/feed?new=true`.
  - `/categories?new=true` is the «Новинки» page (`features/new-arrivals`): the title, «Речі, що з'явились на FULLA за останні 14 днів · оновлюється щодня» (or «за останній місяць» when `newWindowDays` is 30), the groups «Цього тижня» (the last 7 days), «Минулого тижня» (7–14 days) and, only in the widened month, «Раніше цього місяця». Nothing new at all: an empty state with «Перейти в каталог».
  - The swipe feed's «Новинка» hint and boost use `isNew` and `firstPublishedAt` / `newUntil` (×1.5 on the day of the first publication, falling linearly to ×1 at `newUntil`). The 7-day rule and the median baseline are removed.
  - The brand cabinet shows «Новинка до ДД.ММ» (Kyiv date of `newUntil`) next to a Published card while `isNew`.
- Texts: `newArrivalsTexts` in `messages.uk.ts` and `messages.en.ts`.

## Consequences
- **Simpler:** one meaning of «new» on the site; the brand sees exactly until when its card is new; a republish or a re-import can't make old stock «new»; the frontend has no date rule.
- **Harder:** every new statement that publishes a card must keep `first_published_at` (`COALESCE`, never `NULL`); the backfill can't know the true first publication of cards republished before the migration (it takes their last `published_at`), so some cards may be «new» for up to 14 days after the deploy.
- **Postponed:** a per-brand «Новинки» page; notifications about new arrivals; changing 14 / 30 / 12 by configuration (they are constants until the team asks).

## Related stories
US-08.1 (feed), US-31 (publish / unpublish), ADR-0009 (published_at and the feed order), ADR-0014 (import), ADR-0025 (search), ADR-0031 п. 5.
