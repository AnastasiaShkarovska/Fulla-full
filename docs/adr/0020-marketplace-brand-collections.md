# ADR-0020: A marketplace source is one brand; its brands are collections

## Status
Proposed — 2026-12-05; revised 2026-12-02 (only collections with more than 20 products are offered in filters, approved by the team lead, see «Addendum 2026-12-02»); revised 2026-12-03 (Всі. Свої is exempt: every collection with at least one card is offered, see «Addendum 2026-12-03»). Changes how the demo import of ADR-0014 (profile `dev`) shows Всі. Свої. It adds the optional `collectionName` to `FeedCard`, the column `catalog_sources.marketplace_name` and the client parameter `?collection=`. Narrows the «single-brand source only» logo rule of ADR-0015 for marketplaces; the brand tiles of ADR-0015 are otherwise unchanged. Needs the team lead's decision, because it changes the card contract and the schema.

## Context
Всі. Свої is a marketplace of Ukrainian brands. Its feed names a brand per item (`g:brand`: SIL', Tim Faden, Lucky Humanoid…). The importer stores each value as a `source_brands` row, and `GET /api/feed` returned it as `brandName`. As a result, every brand sold on the marketplace looked like a FULLA brand of its own: a tile in «Бренди», an entry in the «Бренд» filter, a brand page and the brand line on the swipe card. Meanwhile Всі. Свої itself appeared nowhere. A buyer sees «SIL'» without knowing that it is bought on vsisvoi.ua, and the brand list fills with small entries of 1–3 products. `catalog_sources` had a `code` and a `logo_url` but no display name.

## Options
1. **Keep every `g:brand` as a brand (status quo).**
   \+ No change.
   − The issues above. The marketplace's own logo can't be shown (ADR-0015: «a marketplace logo is not the brand's»).
2. **Mark marketplaces in configuration (`fulla.brands.marketplaces.<code>: <name>`).**
   \+ No migration.
   − The name lives in YAML and the data in the DB. The feed's SQL needs the map as parameters. A profile without the key silently turns the collections back into brands.
3. **A nullable column `catalog_sources.marketplace_name`, set by the importer (chosen).**
   \+ One SQL place decides `brandName` and `collectionName`, the same in every profile. The importer that knows the source (`VsiSvoiFeedImporter`) also knows it is a marketplace.
   − A migration and one more field in the card contract.

## Decision
Option 3:
- **Schema** — `catalog_sources.marketplace_name varchar(50) NULL`, `CHECK` 2–50 characters (`V20261205_1200`). `NULL` means every source brand is a brand of its own (One By One, Cher'17). `CatalogImporter.marketplaceName()` returns `null` by default, and Всі. Свої returns «Всі. Свої». The importer writes it on every start (`ON CONFLICT (code) DO UPDATE SET marketplace_name`).
- **Feed** — `brandName = COALESCE(bp.name, cs.marketplace_name, sb.name)`. `collectionName = sb.name` only for a marketplace and only when it differs from the marketplace's own fallback name. Otherwise the key is left out of the JSON (never `null`). The feed order still takes turns by `source_brand_id`, so one collection never fills the feed.
- **Brands** — `GET /api/brands` lists a marketplace once, under its name, with the sum of its collections' Published cards. Its logo is the source logo, under the same `dev`-only flag as a single-brand source.
- **Client** — «Бренди», the «Бренд» filter and the brand page work on `brandName`, so a marketplace is one brand there with no extra code. Its tile on the home page looks like every other brand tile (logo or the usual fallback, name, count); the tiles themselves don't change. A brand page with collections shows a «Колекції» block under its header: text pills «Назва · N» only (no photos, no tiles), «Усі · N» first, then the collections by name (`localeCompare("uk")`). Two rows are shown at first, then «Усі колекції (N)» / «Згорнути», like «Усі бренди (N)». The chosen pill is filled (dark background, light text) and has `aria-pressed`. The choice is in the URL (`?brand=<key>&collection=<key>`, the key normalised by the `brandKey` rules). It is kept only with exactly one brand, is cleared when the brand changes, and appears as a filter chip whose ✕ clears it. The card shows the brand, then the collection in smaller text. «Вподобане» and the cart store the optional `collectionName`; items saved before this change read as they were.

## Addendum 2026-12-02: only collections with more than 20 products in filters — approved by the team lead
- **Decision (team lead, 2026-12-02):** a collection is offered as a filter only when it has **more than 20** cards among the cards currently loaded from `GET /api/feed` (Published cards). One constant, `MIN_COLLECTION_SIZE = 20` in `frontend/src/features/catalog/catalog.ts`, and one function, `collectionOptions()`, used by every place that offers collections: the «Колекції» pills of the brand page, the collection chip of the filter panel and of the feed.
- **Small collections stay in the catalogue:** their cards are shown, counted under «Усі · N» and carry their collection line on the card; only the filter option is not offered.
- **`?collection=` of a collection that is not offered** (a small one, e.g. from an old link or a search suggestion): once the whole catalogue is loaded, the brand page shows «Усі» and the parameter is removed from the URL (replace, no new history entry); no chip. While the feed pages are still loading, the parameter is kept, because the collection may still pass the limit.
- **No collection left:** a brand whose collections are all small shows no «Колекції» block.
- Client-only: no endpoint, contract or schema change.

## Addendum 2026-12-03: Всі. Свої — every collection with a card is offered
- **Decision (2026-12-03):** the «more than 20» rule of Addendum 2026-12-02 does **not** apply to «Всі. Свої». Its brand page offers every collection with **at least one** card. The demo import now brings exactly 25 fixed collections of at most 15 cards each (ADR-0014, Addendum 2026-12-03), so with «more than 20» none of them would be offered.
- **Where:** `EVERY_COLLECTION_BRANDS` (the brand key `всі. свої`) and `minCollectionSize(brand)` in `frontend/src/features/catalog/catalog.ts`. `collectionOptions()` uses `minCollectionSize`, so the pills, the chips and `?collection=` follow the same rule everywhere. For every other brand `MIN_COLLECTION_SIZE = 20` stays as it was.
- **Guard:** `collections.test.tsx` («Всі. Свої: every collection with a card») fails if 25 collections of 1–15 cards are not all offered, or if the exemption spreads to another marketplace. The general rule is tested on a neutral marketplace. Changing it **needs the team lead** (CLAUDE.md). Client-only: no endpoint, contract or schema change.

## Consequences
- **Simpler:** the catalogue shows FULLA's real sources as brands. The marketplace gets its logo, one tile and one page, where buyers browse by collection.
- **Harder:** the card contract has one more optional field, kept in sync in Java, `types.ts` and the tests. A collection is matched by name, so a renamed `g:brand` becomes a new collection.
- **Postponed:** collections for registered brands (their own product lines), collection pages or logos, a server-side `?collection=` filter, and a marketplace flag editable without a release.

## Related stories
US-08.1, US-08.2 (feed and card content), US-20 (brand page, Out of Scope; the existing client brand page only gets the pills), US-09 / US-16 («Вподобане»). ADR-0014, ADR-0015, ADR-0004.
