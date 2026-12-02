# ADR-0028: Corsets and bodysuits are clothing; they go into «Футболки й топи»

## Status
Proposed — 2026-12-02. Product decision of the team (corsets and bodysuits are imported). Changes the clothing white list of ADR-0014 / ADR-0017 and the keyword rules of ADR-0019; no schema, API or contract change.

## Context
Every import (Google Merchant / Facebook feeds, Rozetka / Prom YML, Shopify, sitemap + JSON-LD, the dev demo import of ADR-0014 and the brand site import of ADR-0017) keeps only clothing, decided by one white list, `ClothingFilter`. «Корсет» and «боді» were on neither list, so «when unsure, don't import» dropped them, although Ukrainian brands sell them as outer clothing (a corset over a shirt, a bodysuit instead of a top). Real underwear — bras, panties, lingerie bodysuits, pyjamas, swimwear — must stay out (FULLA shows clothing only). There is no CSV import (a CSV feed is reported as `FEED_FORMAT_UNSUPPORTED`), so there is nothing to change for it.

## Options
1. **Keep them out.**
   \+ No risk of lingerie in the feed.
   − Loses a popular group of real clothing; the team decided otherwise.
2. **Import them under a new category «Корсети й боді».**
   \+ Easy to find in the «Категорія одягу» menu.
   − A new key in the fixed list (ADR-0019): migration of the `CHECK`, enum, TS union, contract, names, a 14th menu item; a nearly empty filter entry for most brands (a few products per brand).
3. **Import them under `tops` «Футболки й топи» (chosen).**
   \+ No schema, API or menu change; they are worn as tops, so a buyer browsing tops sees them; search finds them by name («корсет», «боді», ADR-0025); `боді` was already `tops` in `CategoryClassifier`.
   − The menu label does not name them; a separate category can still come later (ADR-0019 «Adding a category»), when there are enough of them.

## Decision
Option 3:
- `ClothingFilter.CLOTHING` gets «корсет», «боді», «corset», «body», «bodysuit». The EXCLUDED list still wins over it, and it is checked in the name, the shop's type and the category path: «Бюстгальтер-корсет», «Мереживне боді білизна», «Боді-купальник», «… > Білизна > Боді» stay out. English «body» is clothing only without cosmetics words, so «lotion», «perfume», «fragrance», «mist», «scrub», «oil» join EXCLUDED («Body lotion»).
- `CategoryClassifier` (and its mirror `shared/categories.ts`) put the nouns «корсет(и…)», «боді», «corset(s)», «body», «bodysuit(s)» into `tops`. Only nouns: «Корсетна сукня» stays a dress.
- Cards already imported are not reclassified by hand: the next import of each source imports the corsets and bodysuits it skipped before (the 300-card cap per source of ADR-0014 still applies).

## Consequences
- **Simpler:** one list to change; no migration or contract change; the same examples test both classifiers (`categories.examples.json`) and the white list (`ClothingFilterTest`).
- **Harder:** a lingerie bodysuit that its shop names only «Боді» with no category is imported; the brand can unpublish it, and the white list can learn more words.
- **Postponed:** a «Корсети й боді» category; the Google taxonomy path «Apparel & Accessories > …» (and «Одяг і аксесуари > …») contains an EXCLUDED word («accessories», «аксесуар»), so a product classified only by it is skipped — an older issue, not changed here.

## Related stories
US-08.1 (feed content), ADR-0014, ADR-0017, ADR-0019, ADR-0025.
