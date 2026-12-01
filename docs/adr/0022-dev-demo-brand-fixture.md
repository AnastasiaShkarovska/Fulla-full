# ADR-0022: Demo brand from a committed fixture (dev profile only)

## Status
Proposed — 2026-11-30. Supplements ADR-0004 (dev seeder) and ADR-0014 (demo catalogue, which rejected a committed fixture *as the way to import*; here a fixture is used only to share one brand made in a cabinet). No change in `prod` or `ops`.

## Context
The brand «Bevza(demo)» (47 published + 4 draft cards) was made by hand in one developer's cabinet: register, consent, then «Імпорт із сайту» of ADR-0017 (demo mode) from `https://bevza.com`. It exists only in that laptop's `backend/.data/pg`, so the rest of the team demos without it. Its photos are `https://cdn.shopify.com/…` URLs; no uploaded images (`images` table) belong to it.

## Options
1. **Each developer repeats the steps by hand** (register + import). − Minutes of clicking per laptop; a later import gives a different set of cards.
2. **Commit a SQL dump of the rows.** − Bypasses the services and their invariants (T-1, T-2, T-9); breaks on the next migration that touches these tables.
3. **Commit a JSON fixture and create the brand at start through the services (chosen).**

## Decision
- **Fixture:** `backend/src/main/resources/dev-seed/bevza-demo.json`: account (fake email `demo-bevza@example.com`, demo password `bevza-demo-2026`, contact name «Демо»), profile (name `Bevza(demo)`, website `https://bevza.com/`), and every card: `externalId`, name, `priceUah`, `photoUrl`, `productUrl`, `status` (`DRAFT`/`PUBLISHED`), `category`, sizes with availability, colours, material, description. No personal data of the developer: the real email and password hash are not exported.
- **Photos:** links to the brand's own `https://` images stay links (ADR-0007, URL variant); nothing is downloaded. A future fixture with uploaded images would carry them as files next to the JSON and store them through `ImageStore`; none is needed now.
- **Loader:** `ua.fulla.ops.DevSeedRunner` (`@Profile("dev")`, `ApplicationRunner`) calls `DemoBrandSeeder` at every start. It goes through the features' services only: `BrandAuthService.registerDemo` (account + profile, T-9), `BrandProfileService.save` (consent with the server's fixed text, A-17), `ProductService.storeBrandImported` (imported Drafts with `external_id`, ADR-0017) and `ProductService.publishImported` (the publish gate, T-1). One transaction: a failure leaves nothing and is logged; the app still starts.
- **Idempotent:** nothing is done when the demo email is registered **or** any brand already has the name `Bevza(demo)` (compared like the login, `NameMatch`). So a restart never duplicates the brand, and a laptop where the brand was made by hand keeps its own brand untouched.
- **Profiles:** the runner bean exists only with `dev`; `prod`, `ops` and tests never seed (tests call the seeder directly).
- **No automatic sync:** the seed creates no `brand_imports` row, so the hourly brand sync of ADR-0017 does not pick the demo brand; «Оновити з сайту зараз» in its cabinet updates the same cards (same `external_id`), never duplicates them.

## Consequences
- **Simpler:** every `npm run dev` on an empty or existing DB shows the same demo brand; login with the documented demo credentials (README «Локальний запуск»).
- **Harder:** the brand's texts and photo links are in git (the copyright exposure ADR-0014 accepted only for a local, unpublished demo; the same rule applies: never deploy a DB with this seed). Prices and stock in the fixture go stale until someone presses «Оновити з сайту зараз» or re-exports the fixture.
- **Postponed:** the generic seeder of ADR-0004 (≥ 4 fake brands, ~30 cards); more demo brands are one more JSON file and one line in `DevSeedRunner`.

## Related stories
US-21, US-22.2, US-25.1, US-31 (the brand flow the seed replays); US-08.1 (feed content, R-P04). ADR-0004, ADR-0007, ADR-0014, ADR-0017.
