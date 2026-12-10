# ADR-0012: Buyer accounts and moving «Вподобане» to the server

## Status
Proposed — 2026-10-28 (revised the same day: one session cookie, see ADR-0006; Java backend); revised 2026-11-26: limits 25 / 100 and the merge over the limit («Limits» below); revised 2026-12-10: three limits 50 / 120 / 220 (FULLA+, ADR-0030)

## Context
Product decision (28 Oct 2026): a buyer can swipe without an account and «Вподобане» is kept in the browser. **If the buyer registers, the likes move to the server.** This brings buyer registration and login (US-02, US-03, now In Scope in `requirements.md`) into the MVP. For registered buyers it overrides digest assumption A-09.
Constraints that still hold: no registration before the feed (BR-03), every buyer function works anonymously (NFR-01), no duplicates (INV-04).
Key fact: favourites are **append-only** in the MVP (removal, US-17, is Out of Scope). Merging two favourite lists is therefore a plain set union with no conflicts.

## Options
1. **Only favourites move to the server, merged by product ID; viewed progress stays in the browser.**
   + One idempotent endpoint handles the merge on login, a single like, and retries. With append-only favourites there is nothing to resolve.
   − Progress is per device: on a new device the buyer sees skipped cards again. Liked cards stay hidden, because favourites are known.
2. **Favourites and all viewed progress (every like/skip) move to the server.**
   + Full continuity across devices.
   − A write on every swipe to a free host that sleeps; a fast-growing table; more scope in a 7-week plan.
3. **An anonymous server ID from the first visit (cookie); registering just claims it.**
   + No migration step.
   − Server data for every visitor who never registers, which goes against NFR-19. A merge is still needed for a second device.

## Decision
Option 1.
- **Data:** `buyer_accounts(id, email UNIQUE (normalized), password_hash)` and `favorites(buyer_id, product_id, created_at, PRIMARY KEY (buyer_id, product_id))`. Auth (Spring Security, BCrypt, in-memory server sessions) is shared with brands (ADR-0006). The account tables are separate, and there is **one session cookie** whose principal records the account type.
- **API:** `POST /api/buyer/register|login|logout`; `GET /api/me/favorites`; `POST /api/me/favorites` with `{ productIds: uuid[] }` (max 500) → `INSERT … ON CONFLICT DO NOTHING` via `JdbcClient` (ADR-0004), unknown IDs ignored, returns the full list. The same endpoint is used for a single like and for the merge.
- **Merge on register/login:** the client sends its local `favoriteIds`; the response (server ∪ local) replaces the local set.
- **Like while logged in:** the local set is updated first (instant counter, US-09 S1), then `POST [id]`. If the request fails, the ID stays local and is re-sent on the next sync (app start, window focus). Double clicks are harmless thanks to the primary key.
- **Feed:** cards in `favoriteIds` count as viewed, so the buyer never sees an already-liked card again on any device.
- **Logout:** clear local favourites and progress (shared-device privacy); the buyer is anonymous again.
- **Entry points:** a call to action in «Вподобане» and in the navigation, **never** in front of the feed (BR-03). The form says what is stored: email and liked products.
- The same email may be both a buyer and a brand (separate tables). In one browser only one of them is logged in at a time; logging in as the other replaces the session (ADR-0006).

### Limits (revised 2026-11-26; 2026-12-10: three levels)
- **Three levels:** a **guest** keeps at most **50** products in «Вподобане» (localStorage), a **registered buyer** at most **120**, a buyer with an **active FULLA+** (ADR-0030) at most **220** (server). Constants: `FAVORITES_LIMIT_GUEST` / `FAVORITES_LIMIT_ACCOUNT` / `FAVORITES_LIMIT_PLUS` in `frontend/src/shared/favoritesLimit.ts`, `FavoritesService.FAVORITES_LIMIT_ACCOUNT` / `FAVORITES_LIMIT_PLUS` on the backend. The backend decides a buyer's limit from the subscription (`PlusService.isActive`; `buyer` → `tryon`, never the other way) and sends it in `GET /api/buyer/me` → `favoritesLimit`, so the client never guesses; until it is loaded the client assumes 120.
- A new product over the limit is **not added**: the client shows «Вподобане заповнене (N з N)»; in the swipe feed the card stays and is not counted as viewed. A product already saved can always be liked again (nothing changes). The dialog and the counter on /favorites say how to keep more: a guest «Увійди — і зберігай до 120 речей» (→ /login), a buyer without FULLA+ «З FULLA+ — до 220 речей» (→ /plus); nothing with FULLA+. /plus lists «До 220 речей у Вподобаному» among the benefits.
- **Merge after login/register:** the guest's ≤ 50 and the server's list together never exceed the buyer's limit (120 / 220). `POST /api/me/favorites` adds the new IDs in the guest's order until the limit; the rest is **not moved** and comes back as `skippedIds`, and the client tells the user how many did not fit. With no room at all for new IDs → `409 FAVORITES_LIMIT_REACHED` (its `message` names the current limit). Parallel writes of one buyer are serialised by locking the account row.
- **FULLA+ cancelled with more than 120 saved:** nothing is removed; adding is refused until the buyer has fewer than 120 (removal: `DELETE /api/me/favorites/{productId}`).

## Consequences
- **Simpler:** the merge is a union, there are no conflicts, and retries are safe. Duplicates are impossible at the DB level.
- **Harder:** +3 screens, +5 endpoints, a second account type in the security config. We now store buyer personal data, so NFR-19 changes and a short privacy note is needed. Scope pressure on the deadline (R-M01). Merge tests are required: two devices, a double click while logged in, a failed request then a retry.
- **Postponed:** removing favourites (US-17 would need tombstones, because a union would bring removed items back), cross-device viewed progress, password reset, email verification, social login.
- **Done:** US-02 and US-03 moved to In Scope with acceptance criteria for the favourites transfer; digest A-09 and NFR-19 updated (28.10.2026).

## Related stories
US-02, US-03 (moved into the MVP), US-01.2, US-09, US-16, US-19.
