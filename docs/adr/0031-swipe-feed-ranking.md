# ADR-0031: Ranking of the swipe feed — fair brand windows, exploration, season and weather, «Новинка», «Популярне», collections

## Status
Proposed — 2026-12-11. Needs the team lead's decision, because it touches several fixed rules:
- `CLAUDE.md` §1.2 / US-11: «Feed order is `published_at, id` only». The swipe deck has been drawn on the client since `brandAffinity.ts`; this ADR goes further (fair brand quotas, season, new arrivals, popularity).
- INV-05 / `session.ts`: a viewed card «never comes back». Now it comes back after **14 days**.
- `CLAUDE.md` §6.13 / NFR-19: nothing about registered buyers beyond the listed data. This ADR stores a buyer's **swiped product IDs with their time for 14 days** (`buyer_swipes`) — a new kind of personal data; it must be added to that list (or option 3a below chosen) before it is accepted.
- `CLAUDE.md` §5.4 «No `DELETE` on business tables»: `buyer_swipes` rows older than 14 days are deleted (data minimisation).
- `docs/architecture/integrations.md`: a new outbound call — **Open-Meteo** (weather), from the server only.
- US-13…US-15 are not touched: the shared card (`ProductCard`) is unchanged; hints and the collection are page wrappers (§5.5).

## Context
The deck order today (`features/feed/brandAffinity.ts`, `personalDeck.ts`): brand scores that learn from likes / skips with decay, at most 2 cards of one brand in a row, and «Персональна стрічка» (style preferences) re-sorting everything after it. Problems:
1. A brand with many cards or many likes fills the screen; small brands are pushed far down — against the idea of FULLA (discovering Ukrainian brands).
2. The buyer sees only more of what they already liked (no exploration).
3. A swiped card is gone for ever; similar cards keep coming right after a «Не сьогодні».
4. Nothing reacts to the season, the weather, new arrivals or what others like now.
5. Long runs of skips (fatigue) have no answer.

## Options
1. **Server-side ranking** (`GET /api/feed` returns the ranked order).
   \+ One place for the rules. − The server would need the guest's history (it has none, NFR-19); a request per swipe or a stale order.
2. **Client-side ranking with server signals (chosen).** The deck is drawn by pure functions in the browser (as `brandAffinity.ts` already does); the server only gives what the browser cannot know: the season/weather profile of the buyer's place and the likes of all buyers in the last 24 hours — one cached request per visit.
   \+ Works for guests without storing anything about them; no request per swipe; testable with a seeded random source. − The rules live in TypeScript; the server keeps a small copy of its own numbers.
3. For the 14-day history of a logged-in buyer: **a) localStorage only** (no new personal data, but not across devices) or **b) `buyer_swipes` on the server (chosen, as the task asks)**, 14 days, deleted after.

## Decision
Option 2 with 3b. Every number is a constant in **one place per side**: `frontend/src/features/feed/feedRules.ts` (`FEED_RULES` and the maps) and `backend/src/main/java/ua/fulla/feed/FeedRules.java`. The older rules keep theirs (`brandAffinity.ts`: `DECAY = 0.85`, like/skip ±1, weight `2^score` clamped to [0.25, 4], `MAX_IN_A_ROW = 2`; `styleRanking.ts`: `WEIGHTS`).

### Weight of a card («use» places)
`weight = brandWeight × style × season × weather × novelty × popularity × similarSkip`
- `brandWeight` — unchanged (`brandAffinity.ts`).
- style — while «Персональна стрічка» is on: `max(0.3, 1 + styleScore × 0.15)`; «Під тебе» as before.
- season ×1.3, weather ×1.4 (п. 4), novelty up to ×1.5 (п. 5), popularity up to ×1.5 (п. 6), similar skip ×0.35 (п. 3).

### The deck (`smartDeck.ts`)
Cards on screen keep their places; then (when due) the surprise; then the brands with a shop in the buyer's place, then the others — **window by window**:

| # | Rule | Constant | Value |
|---|---|---|---|
| 1 | Window size | `windowSize` | 20 |
| 1 | Max share of one brand in a window (while other brands can fill it) | `maxBrandShare` | 0.3 (6 of 20) |
| 1 | Min places of every brand with cards in the current filters | `minPerBrand` | 1 |
| 1 | More brands than places: the brand shown least so far gets the place; the most-shown gives it up | — | — |
| 1 | Windows drawn ahead (the rest follows by weight; the deck is drawn again after every decision) | `windowsAhead` | 5 |
| 2 | Exploration share of a window | `exploreShare` | 0.25 |
| 2 | … while fewer than `warmUpSwipes` decisions | `exploreShareWarmUp` / `warmUpSwipes` | 0.5 / 15 |
| 2 | «Little seen» = fewer decisions than | `littleSeen` | 3 |
| 2 | Exploration weight: 0.1 + unseen brand 3 (little seen 1.5) + unseen colour 2 (1) + unseen category 2 (1) | — | — |
| 3 | A liked / skipped product is out of the feed for | `repeatAfterDays` | 14 days |
| 3 | After «Не сьогодні»: same brand + category + first colour ×`similarSkipFactor` for the next `similarSkipCards` decisions | | 0.35 / 30 |
| 3 | One model (colours of it) at most once in | `modelSpacing` | 20 cards |
| — | At most 2 cards of one brand in a row (kept) | `MAX_IN_A_ROW` | 2 |

Brand = `brandKey(brandName)` for the quotas; the learning keeps `affinityKey` (collection of a marketplace brand, ADR-0020).

### 4. Season and weather
- Season by the month (Ukraine): XII–II winter, III–V spring, VI–VIII summer, IX–XI autumn (`SEASON_BY_MONTH`, `Season.of`).
- `SEASON_CLOTHES` (categories + words of the name): winter — `outerwear`, `knitwear`, «пуховик, пальто, светр, худі, утеплені / флісові / термо, в'язане, вовна»; summer — `dresses`, `shorts`, `tops`, `shirts`, «сукня, шорти, футболка, сорочка, сарафан, льон»; spring and autumn — `jackets`, «тренч, жакет, кардиган, джинси». ×`seasonBoost` = 1.3.
- Weather: the server takes today's forecast of the regional centre of the buyer's place (city → its region in `cities.json`; «Уся Україна» = Kyiv) from **Open-Meteo** (`api.open-meteo.com/v1/forecast`, free, no key) and caches it per region for `WEATHER_CACHE` = 3 h (a failure: `WEATHER_RETRY` = 15 min, meanwhile the season alone). Mean of today's min and max < `COLD_BELOW_C` = 5 °C → `COLD` (winter clothes ×`weatherBoost` = 1.4, hint «Для холодної погоди»); > `HOT_ABOVE_C` = 22 °C → `HOT` (summer clothes ×1.4); precipitation ≥ `RAIN_MM` = 1 mm or probability ≥ `RAIN_PROBABILITY` = 60 % → rain (`WEATHER_CLOTHES.RAIN`: outerwear, jackets, «тренч, плащ, вітрівка, дощовик, парка» ×1.4).
- The browser gets only the «сезонний профіль» `{season, weather: COLD|HOT|MILD|null, rain}` — never coordinates or temperatures. Only the region centre's coordinates are sent to Open-Meteo, nothing about the buyer. `fulla.weather.enabled=false` (tests) never calls out.

### 5. New arrivals
Published less than `newForDays` = 7 days ago: ×(1 + 0.5 × (1 − age/7)), i.e. ×`newMaxBoost` = 1.5 on the day of publishing, linearly to ×1 on day 7. Hint «Новинка».

> **Superseded 2026-12-18 by [ADR-0036](0036-new-arrivals.md):** «Новинка» is the server's `isNew` (first published within the last 14 days, `products.first_published_at`); the boost is ×1.5 on the day of the first publication, falling linearly to ×1 at `newUntil`. `newForDays` and the catalogue's median baseline are removed.

### 6. Popular now
- `POST /api/feed/likes {productId}` — one anonymous like (a product added to «Вподобане» by the heart or a swipe right; `shared/productLists.ts addToFavorites`). Stored as `product_likes (product_id, hour, likes)` — no session, IP or buyer. One like per product and UTC day per tab (sessionStorage, like `brandClicks.ts`); `fulla.feed.max-likes-per-minute` = 60 per IP; Published products only (else 404).
- `GET /api/feed/signals` returns the Published products with likes in the last `POPULAR_WINDOW_HOURS` = 24 h (at most `POPULAR_LIMIT` = 500), counted again at most every `POPULAR_CACHE` = 5 min.
- Boost: 1 + 0.5 × likes / maxLikes — never above `popularMaxBoost` = 1.5; the brand quotas of п. 1 hold on top. Hint «Популярне» on the top `popularTopShare` = 10 % of the liked products (at least one).

### 7. Fatigue
After every `surpriseAfterSkips` = 10 «Не сьогодні» in a row (any like resets the count) the next card is a surprise: the most liked product of all buyers in the last 24 h, else a product of the category the buyer has seen least.

### 8. Collections
About every `collectionEvery` = 25 decisions a collection card is shown on top of the deck: a theme of the season (`COLLECTION_THEMES`: «Образ на побачення», «Все в бежевому», «Офіс без нудьги» all year; «Тепло й стильно» in winter and autumn), taken in turn; the best product (by weight) of each brand that fits the theme (its colours and/or categories / words), from the current queue — so under the current filters. 3–4 products of different brands (`collectionMin` / `collectionMax`); with fewer than 3 there is no collection and the count starts again. Swipe right / «Сподобалось» adds every product to «Вподобане» until its limit (then the limit dialog) and counts them as liked; left / «Не сьогодні» skips the collection; a click opens it (the shared `ProductTile`s, a tile opens the full card). The collection is not a product card and is not undoable.

> **Addendum 2026-12-18 — the looks' rotation («Образи»).** The themes are now ~26 looks (`COLLECTION_THEMES` in `feedRules.ts`, titles in `feedRankingTexts.collections`, uk/en): 12 all year (date, beige, office, allBlack, minimal, cityWeekend, denim, monochrome, everyday, evening, smartCasual, study), 3 per season (winter: warm, winterWalk, cozy; spring: trench, pastel, firstWarm; summer: linen, vacation, summerNight; autumn: layers, autumnTones, rainy) and 2 holiday looks with `dates` (newYear 1 Dec – 1 Jan, valentine 1–14 Feb; UTC). Colours only from `shared/colors.ts`; a look without a colour is picked by categories and/or words of the name. «Тепло й стильно» is now winter only.
> One module decides what is shown, `features/looks/rotation.ts` (pure, tested), for **everyone the same**: the period = ⌊UTC days / 3⌋; every choice is seeded (mulberry32 over an FNV-1a hash of a text with the period).
> - `activeLooks(date, season, cards)`: the season's and all-year looks plus the holiday ones in their dates, only with ≥ 3 fitting things; shuffled by the period; the previous period's first 4 go to the end when there are others, so the first look never repeats two periods in a row. «The previous period» is worked out period by period from 2026-12-01 (`ROTATION_EPOCH`), so it is exactly what was shown.
> - `lookCover`: one of the first 12 fitting things with a photo, seeded by look + period, never the previous period's cover. `lookItems` / `anchorOrder`: the outfit's anchor is chosen seeded among the best candidates (no longer always the first), the other things in a seeded order.
> - `featuredCategories`: «Популярні категорії» of the search — half the most popular categories (by the number of things), half seeded from the rest.
> - Used by: «Образ тижня» in the menu (the period's first look and its cover), the new page **«Образи» (`/looks`)** with every active look in the rotation's order (the menu's «Образи» leads there), the feed's collections (`buildCollection` takes the looks in the rotation's order from `ctx.memory.collections`), and the search's «Популярні категорії». A look picked by words only links to `/search?q=<its first word>` (the feed has no word filter).
> - The outfit rules moved unchanged from `feedCollections.ts` to `features/looks/outfit.ts` (re-exported), so the rotation and the feed share them without a circular import.

### 9. Why a card is there
Pills over the card, in the page wrapper (`PersonalRow`, never inside `ProductCard`): «Під тебе» as before, then at most two (one next to «Під тебе») of «Для холодної погоди», «Новинка», «Популярне», «Новий бренд для тебе» (only on exploration / surprise cards of a brand the buyer has not decided on yet), in this order (`REASON_ORDER`). Texts: `feedRankingTexts` in `messages.uk.ts` (provisional).

### 10. Where things live
- Pure functions with the random source as a parameter: `feedRules.ts`, `smartDeck.ts`, `season.ts`, `freshness.ts`, `swipeMemory.ts`, `feedCollections.ts`; `personalDeck.ts` delegates to `smartDeck.ts`.
- Browser state, one key `fulla.feedSession.v1` (version unchanged; new optional fields): `viewedAt` (id → ms; an ID without a date counts from its first reading), `memory` (decisions, skip streak, recent skip marks, seen brands / colours / categories, cards since the last collection). «Повернути попередню» (ADR-0021) also restores the memory and, for a buyer, deletes the swipe on the server.
- Requests: `GET /api/feed/signals?place=` once per visit and place (TanStack Query, 10 min fresh); `POST /api/feed/likes` per new favourite; a buyer: `POST /api/me/swipes` once per visit (merge, ≤ 500, a later time wins) and one per decision in the background, `DELETE /api/me/swipes/{id}` on undo. Nothing is fetched to rank a swipe.
- Server: `ua.fulla.feed` (`FeedRules`, `Season`, `WeatherPlaces`, `WeatherClient` — JDK `HttpClient`, `FeedSignalsService`, `ProductLikeRepository`, `FeedSignalsController`); `ua.fulla.buyer` (`SwipeHistory*`, ROLE_BUYER via `/api/me/**`). Migration `V20261229_1200__feed_ranking.sql`: `product_likes`, `buyer_swipes`.

## Consequences
- **Easier:** small brands are seen in every window; the feed follows the season and the weather; new arrivals and hits come up without taking over; a long run of skips is broken; every rule is a tested pure function with its number in one file.
- **Harder:** the order is no longer `published_at, id` (US-11); the server stores a buyer's swipes (14 days) and anonymous likes; one more external service (Open-Meteo) — its outage only removes the weather boost.
- **To do before acceptance:** update `docs/architecture/api.md` (`GET /api/feed/signals`, `POST /api/feed/likes`, `GET/POST/DELETE /api/me/swipes`), `data-model.md` (`product_likes`, `buyer_swipes`), `integrations.md` (Open-Meteo), NFR-19 / `CLAUDE.md` §6.13 (swiped IDs), and confirm the texts of the hints and collections.
- **Postponed:** server-side ranking, collections by style tags, undo of a collection, real popularity decay inside the 24 hours.

## Related stories
US-08.1, US-09, US-10, US-16 (favourites from a collection), US-11 (Out of Scope — partly revived), US-02/US-03 (buyer accounts). ADR-0012, ADR-0014, ADR-0019, ADR-0020, ADR-0021.
