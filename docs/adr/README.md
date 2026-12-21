# Architecture Decision Records

Short records of decisions that are expensive to reverse. Options and ratings are in [`../analysis/options.md`](../analysis/options.md); the ADR only fixes the choice.

## Index

| ADR | Title | Status |
|---|---|---|
| [0001](0001-architecture-style.md) | Architecture style: React SPA served by a Spring Boot API, package-by-feature | Proposed |
| [0002](0002-platform-responsive-web.md) | Platform: responsive mobile-first web | Proposed |
| [0003](0003-repository-structure.md) | Repository structure: `backend/`, `frontend/`, contract in `docs/contracts/api.md` | Proposed |
| [0004](0004-postgres-embedded-neon-jdbcclient.md) | Postgres (Neon deployed, embedded locally) + Flyway + `JdbcClient` | Proposed |
| [0005](0005-backend-spring-boot-rest.md) | Backend: Spring Boot 3, REST, Bean Validation, error envelope, hand-written contract | Proposed |
| [0006](0006-auth-spring-security-sessions.md) | Auth: Spring Security, BCrypt, in-memory sessions, one cookie | Proposed |
| [0007](0007-image-storage-in-db.md) | Image storage in Postgres behind `ImageStore` | Proposed |
| [0008](0008-frontend-stack.md) | Frontend stack | Proposed |
| [0009](0009-consistency-and-concurrency.md) | Consistency and concurrency rules | Proposed |
| [0010](0010-deployment-and-hosting.md) | Deployment: local demo; Render + Neon optional | Proposed |
| [0011](0011-quality-and-tooling.md) | Quality and tooling: minimal CI | Proposed |
| [0012](0012-buyer-accounts-favorites-sync.md) | Buyer accounts and moving «Вподобане» to the server | Proposed |
| [0013](0013-frontend-language-typescript.md) | Frontend language: TypeScript (strict) | Proposed |
| [0014](0014-demo-catalog-import.md) | Demo catalogue import from three sites (dev profile only) | Proposed |
| [0015](0015-brand-logos-on-brand-tiles.md) | Brand logos on the home page brand tiles: `GET /api/brands`, consent only | Proposed |
| [0016](0016-buyer-login-email-or-phone.md) | Buyer account by email or phone (no SMS check), with a name | Proposed |
| [0017](0017-brand-site-import.md) | Import of products from the brand's own website, at the brand's request | Proposed |
| [0018](0018-specific-login-errors.md) | Login errors say which field is wrong (account enumeration accepted, attempt limit stays) | Proposed |
| [0019](0019-fixed-clothing-categories.md) | A fixed list of clothing categories: guessed on import, chosen by the brand, filter on the client | Proposed |
| [0020](0020-marketplace-brand-collections.md) | A marketplace source is one brand; its brands are collections | Proposed |
| [0021](0021-feed-undo.md) | «Повернути попередню»: undo of the last swipe decisions in the feed | Proposed |
| [0022](0022-dev-demo-brand-fixture.md) | Demo brand «Bevza(demo)» from a committed fixture (dev profile only) | Proposed |
| [0023](0023-buyer-avatar-wardrobe.md) | «Гардероб їжачка»: items on the buyer's avatar, saved on the server | Proposed |
| [0024](0024-buyer-birth-year.md) | Optional birth year of a registered buyer, shown as an age | Superseded by ADR-0027 |
| [0025](0025-product-search.md) | Product search: PostgreSQL full text + pg_trgm, transliteration, synonyms, suggestions | Proposed |
| [0026](0026-buyer-password-reset-by-email.md) | Buyer password reset by a one-time email link (demo mail = backend log) | Proposed |
| [0027](0027-buyer-date-of-birth.md) | Date of birth instead of the birth year (supersedes ADR-0024) | Proposed |
| [0028](0028-corsets-and-bodysuits-are-clothing.md) | Corsets and bodysuits are clothing, imported into «Футболки й топи» | Proposed |
| [0029](0029-platform-checkout.md) | Checkout on the platform behind the flag `fulla.checkout.enabled` (cart, orders, LiqPay sandbox / fake, Nova Poshta); off by default | Proposed |
| [0030](0030-fulla-plus-virtual-try-on.md) | FULLA+: a demo subscription with a private try-on photo and a virtual try-on behind `TryOnProvider` (demo by default) | Proposed |
| [0031](0031-swipe-feed-ranking.md) | Ranking of the swipe feed: fair brand windows of 20, 25 % exploration, 14 days without repeats, season and Open-Meteo weather, «Новинка», «Популярне», surprise after 10 skips, collections | Proposed |
| [0032](0032-brand-hero-banner-modes.md) | Банер бренду: три режими — AUTO (FULLA chooses two product photos), WIDE (one landscape photo of the brand), PAIR (two portrait photos, uploaded or from its products) | Proposed |
| [0033](0033-payments-to-brand-liqpay.md) | Payments go to each brand's own LiqPay: one payment per brand order, encrypted brand keys, platform-funded discounts off, sales record for a future commission (changes the payment part of ADR-0029) | Proposed |
| [0034](0034-returns-and-exchanges.md) | Returns and exchanges: buyer requests within 14 days of delivery, brand's return-shipping rule, refund through the brand's LiqPay API with its keys, disputes decided by a new FULLA administrator role | Proposed |
| [0035](0035-ask-the-brand.md) | «Запитати бренд»: buyer questions about a product as brand threads (topics, OPEN/ANSWERED/CLOSED), public Q&A chosen by the brand, reports to the FULLA administrator, 24 h highlight | Proposed |
| [0036](0036-new-arrivals.md) | «Новинки»: `products.first_published_at` (set by the first publication only, never reset), one rule — new for 14 days (`NewArrivals`), `isNew` / `newUntil` on cards, `GET /api/search?new=true` (30 days while fewer than 12), the «Новинки» page, the feed's «Новинка», the cabinet's «Новинка до ДД.ММ» | Proposed |
| [0037](0037-brand-rewards.md) | Brand rewards: «Бренд тижня» (Monday job, 5 days as the hero's first slide), daily badges, NEW/SILVER/GOLD levels with a soft feed boost, new-brand boost; only paid, delivered, not returned orders and verified reviews count; `brand_rewards`, `brand_of_week`, `/api/rewards`, `/api/cabinet/rewards`, `/api/admin/rewards` | Proposed |

Status flow: **Proposed** → **Accepted** (the team lead marks it after team review) → **Superseded by ADR-NNNN** (never edit an accepted decision; write a new ADR). While an ADR is Proposed, it is revised in place, with a note in its Status line.

## When to write an ADR

Write one when **at least one** is true:

- reversing it later would take more than ~1 day of work or touch both `backend/` and `frontend/`;
- it adds an external service, an account, or a runtime/tool that every developer must install;
- it changes a shared contract: DB schema conventions, API/error format, `docs/contracts/api.md`;
- it resolves a gap from `requirements-digest.md` in a way that affects code (e.g. "Favorites are references");
- two team members disagreed and the answer must not be re-argued.

Do **not** write one for:

- a library that sits inside one feature package/folder and is easy to swap (date formatting, an icon set);
- naming, formatting, structure inside a feature (lint/format config and code review cover those);
- UI/visual decisions (those belong to the designer's files);
- anything already fixed by an existing ADR. Link to it instead.

## Format

```
# ADR-NNNN: Title
Status | Context | Options (with pros/cons) | Decision | Consequences | Related stories
```

At most one page. 2–3 options. Consequences say what becomes **simpler**, what becomes **harder**, and what is **postponed**.
