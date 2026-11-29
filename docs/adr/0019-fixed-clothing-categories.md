# ADR-0019: A fixed list of clothing categories, guessed on import, chosen by the brand

## Status
Proposed — 2026-11-29. Brings back a part of US-04 (Out of Scope in the MVP story map): the «Категорія одягу» filter of the catalogue and the swipe feed, on the client, over `GET /api/feed`. Needs the team lead's decision, because it changes the card contract and the schema.

## Context
The filter panel had a «Категорія одягу» placeholder («Скоро»). Cards come from three places: brands create them by hand (US-25.1), brands import them from their site (ADR-0017), and the dev demo import fills the catalogue (ADR-0014). Sources describe categories differently: Shopify `product_type` («Сукні», «Dresses»), Google Merchant `g:google_product_category` (a path or a number), shop-specific `g:product_type`, JSON-LD `category`, or nothing at all except the product name. A filter needs one comparable value per card, the same on every side.

## Options
1. **Free-text category from the source.**
   \+ No list to maintain.
   − «Сукні», «Плаття», «Dresses» are three filter entries; hand-made cards have nothing.
2. **A category table editable by an operator.**
   \+ New categories without a release.
   − A new table, an admin UI or ops tooling, and the frontend can't know the names at build time; nothing in the MVP needs that flexibility.
3. **A fixed list of 13 keys in code and a `CHECK` in the database (chosen).**
   \+ One value per card, a stable URL parameter (`?category=dresses`), typed on both sides (`ProductCategory` enum, TS union), names in `messages.uk.ts`.
   − Adding a category needs a migration and a release.

## Decision
Option 3:
- The list and its order are in `data-model.md` §2.3 (`tops` … `home`, `other` last). `products.category` is `NOT NULL DEFAULT 'other'` with a `CHECK`; JSON carries the key as is (lower case, unlike other enums, because it is also the URL value).
- **Guessing** — `CategoryClassifier`, a pure Java function: (1) the source's own data in order of trust (Shopify `product_type`; feed `g:product_type`, then `g:google_product_category`; JSON-LD `category`), for a path its last part first; (2) Ukrainian and English keywords in the name (all cases, word starts); (3) `other`. In one text the keyword that starts first wins. The frontend copies only the name rules to preselect the form; both sides run the same examples (`frontend/src/shared/categories.examples.json`).
- **Brand's choice wins** — the cabinet form has a required «Категорія» list (preselected by the name). A category the brand set (`category_set_manually = true`) is never changed by an import; any other is updated on every import.
- **Existing cards** were filled once from their names by the Flyway Java migration `V20261203_1210` (the source data was not stored, so the next import refines imported cards).
- **Filter** — on the client over `GET /api/feed`, like size and brand: `?category=a&category=b`, OR between categories, AND with the other filters; only categories with cards are shown.

**Adding a category:** one PR with a new migration that replaces `products_category_known`, the enum value (+ `KEY_REGEX`), the TS union and `CATEGORY_KEYS`, the name in `messages.uk.ts`, keywords in both classifiers with examples, a line in `data-model.md` and a revision note here. Removing or renaming a key also needs a data migration of the stored values; keys are never reused for another meaning.

## Consequences
- **Simpler:** one comparable value per card; the filter needs no new endpoint; brands can correct a wrong guess.
- **Harder:** keyword rules are kept in two languages (Java authoritative, TS for the form default) — the shared examples guard that; a misguessed imported card stays in the wrong category until the brand edits it.
- **Postponed:** server-side filtering (`GET /api/feed?category=`), subcategories, gender, sizes per category, categories on brand tiles.

## Related stories
US-04 (Out of Scope part revived: category filter only), US-25.1, US-26, US-08.1. ADR-0002, ADR-0004, ADR-0014, ADR-0017.
