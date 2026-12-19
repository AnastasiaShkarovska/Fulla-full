# ADR-0037: Brand rewards — «Бренд тижня», badges, levels and a soft feed boost

## Status
Proposed — 2026-12-18. Product request of the team: brands should gain from selling through FULLA. Builds on orders and payments ([ADR-0029](0029-platform-checkout.md), [ADR-0033](0033-payments-to-brand-liqpay.md)), returns ([ADR-0034](0034-returns-and-exchanges.md)), «Запитати бренд» ([ADR-0035](0035-ask-the-brand.md)), product reviews, the swipe-feed ranking ([ADR-0031](0031-swipe-feed-ranking.md)) and `first_published_at` ([ADR-0036](0036-new-arrivals.md)).

## Context
A brand that sells well, ships fast, answers questions and gets few returns sees nothing for it on FULLA. Rewards must be computed from data FULLA already has, must not be cheap to fake (a brand buying from itself, reviews from people who never bought), and must not override what the swipe feed learns about the buyer.

## Options
1. **Compute everything live on every request.** \+ No tables, no jobs. − Heavy SQL on every page; «Бренд тижня» must be fixed for 5 days anyway; no history for the administrator.
2. **Daily snapshots + a weekly winner, written by scheduled jobs (chosen).** \+ Cheap reads; a stable week; history for disputes. − Two jobs; values are up to a day old.
3. **Manual choice by the administrator.** \+ Simple. − Not a rule brands can work towards; no progress to show.

## Decision
- **Rules in one place.** `ua.fulla.rewards.RewardRules`: every threshold, window and multiplier below, and the pure checks of them. Change the numbers there (and here).
- **What counts (anti-fraud), `RewardRepository`:**
  - a **completed order** = a brand order with `status = 'delivered'` and `payment_status IN ('paid','cod')` (card paid, or COD handed over), **without** a return request of type RETURN that still counts (the `COUNTED` rule of ADR-0034: not cancelled, not closed without a refund). Cancelled, unpaid and returned orders never count; exchanges do;
  - **the brand's own orders never count**: the order's email or its buyer account's email equals the brand account's email;
  - a **verified review** = a published review whose author has a completed order (as above) with that product. Other reviews don't count for badges or levels;
  - questions asked by a buyer account with the brand's own email don't count.
- **«Бренд тижня».** Every Monday 00:00 Europe/Kyiv (`@Scheduled`, zone Kyiv) the brand with the most completed orders delivered in the past week (Mon 00:00 – Mon 00:00) with **at least 5 items** in them wins. Tie: the bigger paid sum, then more verified reviews written that week, then the brand ID (stable). The winner of the week before can't win (no 2 weeks in a row); neither can a brand whose «Бренд тижня» was revoked within 30 days. It gets **5 days** (Mon 00:00 – Sat 00:00) as the **first slide** of the home page's hero carousel. One row per week (`UNIQUE (starts_at)`, insert `ON CONFLICT DO NOTHING`: a second run or instance changes nothing). No eligible brand: no row, the carousel stays as it is.
- **Badges**, recounted daily at 00:10 Kyiv (and at startup when today's snapshot is missing):
  - `BUYERS_FAVORITE` «Улюблений бренд покупців»: ≥ 10 verified reviews (all time) and an average ≥ 4.5;
  - `FAST_SHIPPING` «Швидка відправка»: of the brand's paid/COD, not cancelled orders created in the last 30 days, ≥ 90 % shipped within 2 days of the order; at least 10 orders. An unshipped order younger than 2 days is not counted yet;
  - `FAST_REPLIES` «Швидко відповідає»: the median time from a thread's first buyer message to the brand's first answer, threads of the last 30 days, **< 24 h**; at least 5 threads. An unanswered thread counts with its waiting time so far;
  - `FEW_RETURNS` «Мало повернень»: of the items in delivered paid orders of the last 90 days, **< 5 %** in counted return requests; at least 20 items.
- **Levels** `NEW` / `SILVER` / `GOLD`: completed orders delivered in the last 90 days ≥ 0 / 20 / 100; GOLD also needs a verified-review average ≥ 4.3. **Feed multiplier** 1.0 / 1.1 / 1.2.
- **New brand**: for 14 days after the brand's first publication (`min(first_published_at)`) its feed multiplier is ×1.3 on top of the level's.
- **Feed boost is soft.** The server sends `feedBoost` per brand; the client multiplies the card's weight in `smartDeck.cardWeight` by it, after brand affinity, style, season, novelty and popularity. It never changes which cards are excluded and never outweighs a strong personal signal (max ×1.56).
- **Tables** (migration `V20270110_1200__brand_rewards.sql`):
  - `brand_rewards` — one row per brand and Kyiv day (`period`, `UNIQUE (brand_id, period)`): `tier`, `badges varchar(20)[]` and the numbers behind them (for the administrator and the cabinet);
  - `brand_of_week` — `brand_id`, `starts_at`, `ends_at`, the winning numbers, `revoked_at` / `revoke_reason` / `revoked_by`;
  - `brand_reward_revocations` — the administrator's manual removals with the reason: a removed badge or level (back to `NEW`) stays removed for 30 days, through the daily recounts; a removed «Бренд тижня» ends at once.
- **API.**
  - `GET /api/rewards` (public): `{ brandOfWeek: { brandName, startsAt, endsAt } | null, brands: [{ brandName, tier, badges, feedBoost, newBrand }] }` — only brands with a level above NEW, a badge or the new-brand boost. Cards and brand pages show a brand's badges by its name (a card carries `brandName`).
  - `GET /api/cabinet/rewards` (ROLE_BRAND): the brand's level, boost, badges with progress (`value`, `target`, `sample`, `minSample`, `missing` = how many more orders / reviews / items are needed), the next level (`ordersMissing`, rating), and «Бренд тижня» of the current week so far (`ordersMissing`, `itemsMissing` to beat today's leader and reach 5 items; `eligible`).
  - `GET /api/admin/rewards` (ROLE_ADMIN): every brand's last snapshot, active revocations and the current «Бренд тижня»; `POST /api/admin/rewards/{brandId}/revoke { reward, reason }` with `reward` one of the badges, `TIER` or `BRAND_OF_WEEK`, `reason` 1–500 characters (`400 VALIDATION_FAILED`), unknown brand `404 NOT_FOUND`, a reward the brand doesn't hold `409 INVALID_STATE`.

## Consequences
- Simpler: one class holds every number; reads are single-table lookups; the week is fixed and auditable.
- Harder: values lag up to a day; every new order/return status must keep the «completed» rule in step.
- Postponed: the cabinet and admin screens and the badge chips on cards (the API is ready); notifications to brands; matching a brand's own orders by phone.

## Related stories
Brand cabinet (orders, returns, questions), the home page's hero carousel, the swipe feed (ADR-0031).
